begin;

-- Supabase PostgREST may expose the JWT role in request.jwt.claims instead of
-- the legacy request.jwt.claim.role setting. Read both so server-side
-- service-role RPCs continue to pass their intended authorization checks.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
      coalesce(auth.jwt() ->> 'role', current_setting('request.jwt.claim.role', true)) = 'service_role',
      false
    )
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'
        and p.is_owner
    );
$$;

create or replace function public.is_product_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
      coalesce(auth.jwt() ->> 'role', current_setting('request.jwt.claim.role', true)) = 'service_role',
      false
    )
    or public.has_admin_permission('products', 'create');
$$;

create or replace function public.current_admin_actor_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', current_setting('request.jwt.claim.role', true), '');
  v_headers jsonb;
  v_actor uuid;
begin
  if v_role = 'service_role' then
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    v_actor := nullif(v_headers ->> 'x-admin-actor-id', '')::uuid;
    if exists (
      select 1 from public.profiles p
      where p.id = v_actor and p.role = 'admin'
    ) then
      return v_actor;
    end if;
    return null;
  end if;
  return auth.uid();
end;
$$;

create or replace function public.fill_admin_actor_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_row jsonb;
begin
  if coalesce(auth.jwt() ->> 'role', current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    return new;
  end if;

  v_actor := public.current_admin_actor_id();
  if v_actor is null then return new; end if;

  v_row := to_jsonb(new);
  if v_row ? 'created_by' and nullif(v_row ->> 'created_by', '') is null then
    v_row := jsonb_set(v_row, '{created_by}', to_jsonb(v_actor::text), true);
  end if;
  if v_row ? 'actor_id' and nullif(v_row ->> 'actor_id', '') is null then
    v_row := jsonb_set(v_row, '{actor_id}', to_jsonb(v_actor::text), true);
  end if;
  if v_row ? 'updated_by' then
    v_row := jsonb_set(v_row, '{updated_by}', to_jsonb(v_actor::text), true);
  end if;
  new := jsonb_populate_record(new, v_row);
  return new;
end;
$$;

notify pgrst, 'reload schema';
commit;
