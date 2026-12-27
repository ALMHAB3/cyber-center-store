begin;

alter table public.profiles
  add column if not exists is_owner boolean not null default false;

alter table public.products
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

create index if not exists products_created_by_idx on public.products (created_by);

-- Full administrative operations belong to the owner. Other admins get only
-- the explicit product-creation and daily-sales capabilities below.
create or replace function public.is_admin()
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
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_product_admin() from public, anon;
grant execute on function public.is_product_admin() to authenticated, service_role;

drop policy if exists "products: product admin read all" on public.products;
create policy "products: product admin read all" on public.products
  for select to authenticated
  using ((select public.is_product_admin()));

drop policy if exists "products: product admin create own" on public.products;
create policy "products: product admin create own" on public.products
  for insert to authenticated
  with check ((select public.is_product_admin()) and created_by = (select auth.uid()));

drop policy if exists "product_images: product admin create own" on public.product_images;
create policy "product_images: product admin create own" on public.product_images
  for insert to authenticated
  with check (
    (select public.is_product_admin())
    and exists (
      select 1
      from public.products p
      where p.id = product_id
        and (p.created_by = (select auth.uid()) or (select public.is_admin()))
    )
  );

drop policy if exists "product_variants: product admin read all" on public.product_variants;
create policy "product_variants: product admin read all" on public.product_variants
  for select to authenticated
  using ((select public.is_product_admin()));

drop policy if exists "media: product admin upload product images" on storage.objects;
create policy "media: product admin upload product images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and name like 'products/%'
    and (select public.is_product_admin())
  );

create or replace function public.add_product_variants(
  p_product_id bigint,
  p_variants jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_color_name text;
  v_color_hex text;
  v_sku text;
  v_image_path text;
  v_stock integer;
begin
  if not public.is_product_admin() then
    raise exception 'غير مصرح';
  end if;

  if not exists (
    select 1 from public.products p
    where p.id = p_product_id
      and (p.created_by = (select auth.uid()) or public.is_admin())
  ) then
    raise exception 'المنتج غير موجود أو لا يمكن تعديله';
  end if;

  if p_variants is null
     or jsonb_typeof(p_variants) <> 'array'
     or jsonb_array_length(p_variants) > 24 then
    raise exception 'عدد الألوان غير صالح';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_variants) e
    where nullif(e ->> 'variant_id', '') is not null
  ) then
    raise exception 'يمكن لهذا الدور إضافة ألوان جديدة فقط';
  end if;

  if (select count(*) from jsonb_array_elements(p_variants))
     <> (select count(distinct lower(trim(e ->> 'color_name'))) from jsonb_array_elements(p_variants) e) then
    raise exception 'لا تكرر اسم اللون للمنتج نفسه';
  end if;

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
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
       or v_stock < 0
       or v_stock > 1000000 then
      raise exception 'أدخل اسم اللون وصورته ومخزونه بشكل صحيح';
    end if;

    insert into public.product_variants (product_id, color_name, color_hex, sku, image_path, stock)
    values (p_product_id, v_color_name, v_color_hex, v_sku, v_image_path, v_stock);
  end loop;
end;
$$;

revoke all on function public.add_product_variants(bigint, jsonb) from public, anon;
grant execute on function public.add_product_variants(bigint, jsonb) to authenticated;

create or replace function public.product_manager_daily_sales(p_day date)
returns table (orders_count bigint, items_sold bigint, net_sales numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_product_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_day is null then
    raise exception 'اختر تاريخاً صحيحاً';
  end if;

  return query
  select
    count(*),
    coalesce((
      select sum(oi.quantity)::bigint
      from public.order_items oi
      join public.orders item_order on item_order.id = oi.order_id
      where item_order.status <> 'cancelled'
        and (item_order.created_at at time zone 'Africa/Tripoli')::date = p_day
    ), 0)::bigint,
    coalesce(sum(o.subtotal - o.product_discount - o.coupon_discount), 0)::numeric
  from public.orders o
  where o.status <> 'cancelled'
    and (o.created_at at time zone 'Africa/Tripoli')::date = p_day;
end;
$$;

revoke all on function public.product_manager_daily_sales(date) from public, anon;
grant execute on function public.product_manager_daily_sales(date) to authenticated;

notify pgrst, 'reload schema';
commit;
