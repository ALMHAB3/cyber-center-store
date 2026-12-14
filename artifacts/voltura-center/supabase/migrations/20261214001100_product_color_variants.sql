alter table public.products
  add column unassigned_stock integer not null default 0 check (unassigned_stock >= 0);

update public.products
set unassigned_stock = stock
where unassigned_stock = 0 and stock > 0;

create table public.product_variants (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  color_name text not null check (char_length(trim(color_name)) between 1 and 60),
  color_hex text not null check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  sku text check (sku is null or char_length(trim(sku)) <= 60),
  image_path text not null check (char_length(trim(image_path)) between 1 and 500),
  stock integer not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, id)
);
create unique index product_variants_color_unique
  on public.product_variants (product_id, lower(trim(color_name))) where is_active;
create unique index product_variants_sku_unique
  on public.product_variants (sku) where is_active and sku is not null and trim(sku) <> '';
create index product_variants_product_active_idx
  on public.product_variants (product_id, is_active, id);
create trigger product_variants_updated_at
  before update on public.product_variants
  for each row execute function public.set_updated_at();

alter table public.product_variants enable row level security;
create policy "product_variants: public active read" on public.product_variants
  for select to anon, authenticated
  using (
    is_active
    and exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy "product_variants: admin read all" on public.product_variants
  for select to authenticated
  using (public.is_admin());
grant select on public.product_variants to anon, authenticated;
revoke insert, update, delete on public.product_variants from anon, authenticated;

create or replace function public.sync_product_stock_breakdown()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_variant_stock bigint;
begin
  if tg_op = 'INSERT' then
    if new.unassigned_stock = 0 and new.stock > 0 then
      new.unassigned_stock := new.stock;
    end if;
    new.stock := new.unassigned_stock;
    return new;
  end if;

  if current_setting('app.variant_stock_sync', true) = '1' then
    select coalesce(sum(v.stock), 0)::bigint into v_variant_stock
    from public.product_variants v
    where v.product_id = new.id and v.is_active;
    new.stock := new.unassigned_stock + v_variant_stock;
    return new;
  end if;

  -- Older admin tools and receipt functions still update products.stock directly.
  -- Treat their change as unassigned stock, then recalculate the aggregate.
  if new.unassigned_stock is not distinct from old.unassigned_stock
     and new.stock is distinct from old.stock then
    new.unassigned_stock := greatest(0, old.unassigned_stock + (new.stock - old.stock));
  end if;

  select coalesce(sum(v.stock), 0)::bigint into v_variant_stock
  from public.product_variants v
  where v.product_id = new.id and v.is_active;
  new.stock := new.unassigned_stock + v_variant_stock;
  return new;
end;
$$;

create trigger products_stock_breakdown
  before insert or update of stock, unassigned_stock on public.products
  for each row execute function public.sync_product_stock_breakdown();

create or replace function public.sync_product_stock_from_variants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product_id bigint;
  v_stock bigint;
begin
  v_product_id := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  select coalesce(sum(v.stock), 0)::bigint into v_stock
  from public.product_variants v
  where v.product_id = v_product_id and v.is_active;

  perform set_config('app.variant_stock_sync', '1', true);
  update public.products
  set stock = unassigned_stock + v_stock
  where id = v_product_id;
  perform set_config('app.variant_stock_sync', '', true);

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    select coalesce(sum(v.stock), 0)::bigint into v_stock
    from public.product_variants v
    where v.product_id = old.product_id and v.is_active;
    perform set_config('app.variant_stock_sync', '1', true);
    update public.products
    set stock = unassigned_stock + v_stock
    where id = old.product_id;
    perform set_config('app.variant_stock_sync', '', true);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger product_variants_sync_stock
  after insert or update of stock, is_active or delete on public.product_variants
  for each row execute function public.sync_product_stock_from_variants();
revoke execute on function public.sync_product_stock_from_variants() from public, anon, authenticated;

create or replace function public.save_product_variants(p_product_id bigint, p_variants jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_variant_id bigint;
  v_color_name text;
  v_color_hex text;
  v_sku text;
  v_image_path text;
  v_stock integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'المنتج غير موجود';
  end if;
  if p_variants is null or jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) > 24 then
    raise exception 'عدد الألوان غير صالح';
  end if;
  if (select count(*) from jsonb_array_elements(p_variants))
     <> (select count(distinct lower(trim(e ->> 'color_name'))) from jsonb_array_elements(p_variants) e) then
    raise exception 'لا تكرر اسم اللون للمنتج نفسه';
  end if;
  if (select count(*) from jsonb_array_elements(p_variants) where nullif(value ->> 'variant_id', '') is not null)
     <> (select count(distinct ((value ->> 'variant_id')::bigint)) from jsonb_array_elements(p_variants) where nullif(value ->> 'variant_id', '') is not null) then
    raise exception 'بيانات الألوان غير صالحة';
  end if;

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_variant_id := nullif(v_item ->> 'variant_id', '')::bigint;
    v_color_name := trim(coalesce(v_item ->> 'color_name', ''));
    v_color_hex := trim(coalesce(v_item ->> 'color_hex', ''));
    v_sku := nullif(trim(v_item ->> 'sku'), '');
    v_image_path := trim(coalesce(v_item ->> 'image_path', ''));
    v_stock := coalesce((v_item ->> 'stock')::integer, -1);
    if char_length(v_color_name) not between 1 and 60
       or v_color_hex !~ '^#[0-9A-Fa-f]{6}$'
       or char_length(v_image_path) not between 1 and 500
       or v_image_path not like 'products/%'
       or (v_sku is not null and char_length(v_sku) > 60)
       or v_stock < 0 or v_stock > 1000000 then
      raise exception 'أدخل اسم اللون وصورته ومخزونه بشكل صحيح';
    end if;
    if v_variant_id is not null and not exists (
      select 1 from public.product_variants where id = v_variant_id and product_id = p_product_id
    ) then
      raise exception 'أحد الألوان لا يتبع هذا المنتج';
    end if;
  end loop;

  if exists (
    select 1
    from public.product_variants v
    where v.product_id = p_product_id
      and v.is_active
      and v.stock > 0
      and not exists (
        select 1 from jsonb_array_elements(p_variants) e
        where nullif(e ->> 'variant_id', '')::bigint = v.id
      )
  ) then
    raise exception 'لا يمكن حذف لون له مخزون؛ صفّر مخزونه أو أعده للقائمة أولاً';
  end if;

  update public.product_variants v
  set is_active = false
  where v.product_id = p_product_id and v.is_active
    and not exists (
      select 1 from jsonb_array_elements(p_variants) e
      where nullif(e ->> 'variant_id', '')::bigint = v.id
    );

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_variant_id := nullif(v_item ->> 'variant_id', '')::bigint;
    v_color_name := trim(v_item ->> 'color_name');
    v_color_hex := trim(v_item ->> 'color_hex');
    v_sku := nullif(trim(v_item ->> 'sku'), '');
    v_image_path := trim(v_item ->> 'image_path');
    v_stock := (v_item ->> 'stock')::integer;
    if v_variant_id is null then
      insert into public.product_variants (product_id, color_name, color_hex, sku, image_path, stock)
      values (p_product_id, v_color_name, v_color_hex, v_sku, v_image_path, v_stock);
    else
      update public.product_variants
      set color_name = v_color_name, color_hex = v_color_hex, sku = v_sku,
          image_path = v_image_path, stock = v_stock, is_active = true
      where id = v_variant_id and product_id = p_product_id;
    end if;
  end loop;

end;
$$;

revoke execute on function public.save_product_variants(bigint, jsonb) from public, anon;
grant execute on function public.save_product_variants(bigint, jsonb) to authenticated;

notify pgrst, 'reload schema';
