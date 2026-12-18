begin;

alter table public.profiles
  add column if not exists admin_permissions jsonb;

alter table public.profiles
  drop constraint if exists profiles_admin_permissions_object_check;
alter table public.profiles
  add constraint profiles_admin_permissions_object_check
  check (admin_permissions is null or jsonb_typeof(admin_permissions) = 'object');

revoke update (admin_permissions) on public.profiles from authenticated, anon;

create or replace function public.has_admin_permission(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and (
        p.is_owner
        or (
          p.admin_permissions is null
          and (
            (p_module = 'products' and p_action in ('view', 'create'))
            or (p_module = 'daily_sales' and p_action = 'view')
          )
        )
        or (p.admin_permissions -> p_module ->> p_action) = 'true'
      )
  );
$$;

revoke all on function public.has_admin_permission(text, text) from public, anon;
grant execute on function public.has_admin_permission(text, text) to authenticated, service_role;

-- Server actions use the service role only after their own module/action guard.
-- Ordinary authenticated requests still pass is_admin() only for the owner.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false)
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
  select coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false)
    or public.has_admin_permission('products', 'create');
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
revoke all on function public.is_product_admin() from public, anon;
grant execute on function public.is_product_admin() to authenticated, service_role;

create or replace function public.current_admin_actor_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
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

revoke all on function public.current_admin_actor_id() from public, anon;
grant execute on function public.current_admin_actor_id() to authenticated, service_role;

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
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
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

do $$
declare
  v_table text;
begin
  for v_table in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema
     and t.table_name = c.table_name
    where c.table_schema = 'public'
      and c.column_name in ('created_by', 'updated_by', 'actor_id')
      and t.table_type = 'BASE TABLE'
    group by c.table_name
  loop
    execute format('drop trigger if exists admin_actor_fields on public.%I', v_table);
    execute format(
      'create trigger admin_actor_fields before insert or update on public.%I for each row execute function public.fill_admin_actor_fields()',
      v_table
    );
  end loop;
end;
$$;

create or replace function public.log_accounting_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'receipt_id', v_old ->> 'receipt_id', 'unknown');
  insert into public.accounting_audit_log (entity_type, entity_id, action, old_data, new_data, actor_id)
  values (tg_table_name, v_id, tg_op, v_old, v_new, public.current_admin_actor_id());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Direct browser uploads are limited by the same permissions as their admin area.
drop policy if exists "media: permissioned admin insert" on storage.objects;
create policy "media: permissioned admin insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (
      (name like 'products/%' and (public.has_admin_permission('products', 'create') or public.has_admin_permission('products', 'edit')))
      or (name like 'categories/%' and (public.has_admin_permission('categories', 'create') or public.has_admin_permission('categories', 'edit')))
      or (name like 'brands/%' and (public.has_admin_permission('brands', 'create') or public.has_admin_permission('brands', 'edit')))
      or (name like 'banners/%' and (public.has_admin_permission('banners', 'create') or public.has_admin_permission('banners', 'edit')))
    )
  );

drop policy if exists "media: permissioned admin update" on storage.objects;
create policy "media: permissioned admin update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'media'
    and (
      (name like 'products/%' and public.has_admin_permission('products', 'edit'))
      or (name like 'categories/%' and public.has_admin_permission('categories', 'edit'))
      or (name like 'brands/%' and public.has_admin_permission('brands', 'edit'))
      or (name like 'banners/%' and public.has_admin_permission('banners', 'edit'))
    )
  )
  with check (
    bucket_id = 'media'
    and (
      (name like 'products/%' and public.has_admin_permission('products', 'edit'))
      or (name like 'categories/%' and public.has_admin_permission('categories', 'edit'))
      or (name like 'brands/%' and public.has_admin_permission('brands', 'edit'))
      or (name like 'banners/%' and public.has_admin_permission('banners', 'edit'))
    )
  );

drop policy if exists "media: permissioned admin delete" on storage.objects;
create policy "media: permissioned admin delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and (
      (name like 'products/%' and public.has_admin_permission('products', 'delete'))
      or (name like 'categories/%' and public.has_admin_permission('categories', 'delete'))
      or (name like 'brands/%' and public.has_admin_permission('brands', 'delete'))
      or (name like 'banners/%' and public.has_admin_permission('banners', 'delete'))
    )
  );

drop policy if exists "supplier invoices: permissioned admin read" on storage.objects;
create policy "supplier invoices: permissioned admin read" on storage.objects
  for select to authenticated
  using (bucket_id = 'supplier-invoices' and public.has_admin_permission('shipments', 'view'));

drop policy if exists "supplier invoices: permissioned admin insert" on storage.objects;
create policy "supplier invoices: permissioned admin insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'supplier-invoices'
    and (public.has_admin_permission('shipments', 'create') or public.has_admin_permission('shipments', 'edit'))
  );

drop policy if exists "supplier invoices: permissioned admin update" on storage.objects;
create policy "supplier invoices: permissioned admin update" on storage.objects
  for update to authenticated
  using (bucket_id = 'supplier-invoices' and public.has_admin_permission('shipments', 'edit'))
  with check (bucket_id = 'supplier-invoices' and public.has_admin_permission('shipments', 'edit'));

drop policy if exists "supplier invoices: permissioned admin delete" on storage.objects;
create policy "supplier invoices: permissioned admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'supplier-invoices' and public.has_admin_permission('shipments', 'edit'));

notify pgrst, 'reload schema';
commit;
