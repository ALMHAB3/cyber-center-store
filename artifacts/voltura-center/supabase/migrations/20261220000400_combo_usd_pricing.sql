begin;

create or replace function public.admin_save_bundle_offer(
  p_id bigint,
  p_name text,
  p_description text,
  p_price_lyd integer,
  p_price_usd numeric,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_is_active boolean,
  p_items jsonb
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_product_count integer;
  v_total_usd numeric;
  v_rate numeric;
  v_price_lyd integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 100
     or char_length(coalesce(p_description, '')) > 500
     or p_price_usd is null or p_price_usd <= 0
     or (p_starts_at is not null and p_ends_at is not null and p_ends_at <= p_starts_at)
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 2 and 10 then
    raise exception 'بيانات عرض الكومبو غير صالحة';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer)
    where item.product_id is null
       or item.quantity not between 1 and 99
       or not exists (
         select 1 from public.products p
         where p.id = item.product_id and p.is_active
       )
       or (
         item.variant_id is not null
         and not exists (
           select 1 from public.product_variants pv
           where pv.id = item.variant_id
             and pv.product_id = item.product_id
             and pv.is_active
         )
       )
       or (
         item.variant_id is null
         and exists (
           select 1 from public.products p
           where p.id = item.product_id
             and p.unassigned_stock = 0
             and exists (
               select 1 from public.product_variants pv
               where pv.product_id = p.id and pv.is_active
             )
         )
       )
  ) then
    raise exception 'اختر منتجات نشطة ومخزوناً صالحاً لكل مكوّن';
  end if;

  select count(*),
         sum(
           (case
             when p.discount_percent > 0
               then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
             else p.price_usd
           end) * item.quantity
         )
  into v_product_count, v_total_usd
  from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer)
  join public.products p on p.id = item.product_id and p.is_active;

  if v_product_count <> jsonb_array_length(p_items)
     or v_product_count <> (select count(distinct item.product_id)
       from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer)) then
    raise exception 'لا يمكن تكرار المنتج داخل الكومبو';
  end if;
  if p_price_usd >= v_total_usd then
    raise exception 'سعر الكومبو يجب أن يقل عن مجموع أسعار المنتجات بالدولار';
  end if;

  select settings.usd_to_lyd
  into v_rate
  from public.store_settings as settings
  where settings.id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
  v_price_lyd := ceil((p_price_usd * v_rate) / 5) * 5;

  if p_id is null then
    insert into public.bundle_offers (
      name, description, price_lyd, price_usd, starts_at, ends_at, is_active, created_by
    )
    values (
      trim(p_name), nullif(trim(coalesce(p_description, '')), ''),
      v_price_lyd, p_price_usd, p_starts_at, p_ends_at, coalesce(p_is_active, true),
      public.current_admin_actor_id()
    )
    returning id into v_id;
  else
    update public.bundle_offers
    set name = trim(p_name),
        description = nullif(trim(coalesce(p_description, '')), ''),
        price_lyd = v_price_lyd,
        price_usd = p_price_usd,
        starts_at = p_starts_at,
        ends_at = p_ends_at,
        is_active = coalesce(p_is_active, true)
    where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'عرض الكومبو غير موجود'; end if;
    delete from public.bundle_offer_items where bundle_id = v_id;
  end if;

  insert into public.bundle_offer_items (bundle_id, product_id, variant_id, quantity)
  select v_id, item.product_id, item.variant_id, item.quantity
  from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer);

  return v_id;
end;
$$;

revoke all on function public.admin_save_bundle_offer(bigint, text, text, integer, numeric, timestamptz, timestamptz, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_save_bundle_offer(bigint, text, text, integer, numeric, timestamptz, timestamptz, boolean, jsonb)
  to service_role;

commit;
