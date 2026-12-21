begin;

-- Older combo rows stored a specific color. Combos now target products and let
-- the customer choose the available color when adding the offer to the cart.
update public.bundle_offer_items
set variant_id = null
where variant_id is not null;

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
    from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer)
    where item.product_id is null
       or item.quantity is null
       or item.quantity not between 1 and 99
       or not exists (
         select 1 from public.products p
         where p.id = item.product_id
           and p.is_active
           and p.unassigned_stock + coalesce((
             select sum(pv.stock)
             from public.product_variants pv
             where pv.product_id = p.id and pv.is_active
           ), 0) >= item.quantity
       )
  ) then
    raise exception 'اختر منتجات نشطة وبكمية متوفرة';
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
  from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer)
  join public.products p on p.id = item.product_id and p.is_active;

  if v_product_count <> jsonb_array_length(p_items)
     or v_product_count <> (
       select count(distinct item.product_id)
       from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer)
     ) then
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
  select v_id, item.product_id, null, item.quantity
  from jsonb_to_recordset(p_items) as item(product_id bigint, quantity integer);

  return v_id;
end;
$$;

revoke all on function public.admin_save_bundle_offer(bigint, text, text, integer, numeric, timestamptz, timestamptz, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.admin_save_bundle_offer(bigint, text, text, integer, numeric, timestamptz, timestamptz, boolean, jsonb)
  to service_role;

create or replace function public.apply_bundle_offer_discount()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_count integer;
  v_currency text;
  v_rate numeric;
  v_offer record;
  v_missing integer;
  v_repeats integer;
  v_savings_lyd integer := 0;
  v_savings_usd numeric(14, 2) := 0;
  v_accounting_discount integer := 0;
begin
  if coalesce(current_setting('app.place_order_payment_choice', true), '') <> 'on' then
    return null;
  end if;

  select count(distinct new_items.order_id)
  into v_order_count
  from new_bundle_order_items as new_items;
  if v_order_count <> 1 then return null; end if;

  select new_items.order_id
  into v_order_id
  from new_bundle_order_items as new_items
  limit 1;
  if v_order_id is null then return null; end if;

  v_currency := upper(coalesce(current_setting('app.place_order_payment_currency', true), 'LYD'));
  if v_currency not in ('LYD', 'USD') then return null; end if;

  create temporary table if not exists _bundle_order_available (
    product_id bigint not null primary key,
    quantity integer not null
  ) on commit drop;
  truncate table pg_temp._bundle_order_available;
  insert into pg_temp._bundle_order_available (product_id, quantity)
  select oi.product_id, sum(oi.quantity)::integer
  from public.order_items oi
  where oi.order_id = v_order_id and oi.product_id is not null
  group by oi.product_id;

  for v_offer in
    select
      bo.id,
      bo.price_lyd,
      bo.price_usd,
      case when v_currency = 'USD'
        then sum(
          (case
            when p.discount_percent > 0
              then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
            else p.price_usd
          end) * bi.quantity
        ) - bo.price_usd
        else sum(p.sale_price::numeric * bi.quantity) - bo.price_lyd
      end as savings_per_set
    from public.bundle_offers bo
    join public.bundle_offer_items bi on bi.bundle_id = bo.id
    join public.products p on p.id = bi.product_id and p.is_active
    where bo.is_active
      and (bo.starts_at is null or bo.starts_at <= now())
      and (bo.ends_at is null or bo.ends_at > now())
    group by bo.id, bo.price_lyd, bo.price_usd
    having count(*) >= 2
    order by savings_per_set desc, bo.id
  loop
    if coalesce(v_offer.savings_per_set, 0) <= 0 then continue; end if;

    select count(*) filter (where available.product_id is null),
           min(floor(available.quantity::numeric / item.quantity)::integer)
    into v_missing, v_repeats
    from public.bundle_offer_items item
    left join pg_temp._bundle_order_available available
      on available.product_id = item.product_id
    where item.bundle_id = v_offer.id;

    if coalesce(v_missing, 1) > 0 or coalesce(v_repeats, 0) < 1 then continue; end if;

    if v_currency = 'USD' then
      v_savings_usd := v_savings_usd
        + round(v_offer.savings_per_set * v_repeats, 2);
    else
      v_savings_lyd := v_savings_lyd
        + round(v_offer.savings_per_set * v_repeats)::integer;
    end if;

    update pg_temp._bundle_order_available available
    set quantity = available.quantity - item.quantity * v_repeats
    from public.bundle_offer_items item
    where item.bundle_id = v_offer.id
      and available.product_id = item.product_id;
  end loop;

  if v_currency = 'USD' and v_savings_usd > 0 then
    select s.usd_to_lyd into v_rate
    from public.store_settings s
    where s.id = 1;
    if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;
    v_accounting_discount := round(v_savings_usd * v_rate)::integer;
  else
    v_accounting_discount := v_savings_lyd;
  end if;

  if v_accounting_discount > 0 or v_savings_usd > 0 then
    update public.orders o
    set bundle_discount_lyd = v_accounting_discount,
        bundle_discount_usd = v_savings_usd,
        product_discount = o.product_discount + v_accounting_discount,
        total = o.total - v_accounting_discount
    where o.id = v_order_id;
  end if;
  return null;
end;
$$;

notify pgrst, 'reload schema';
commit;
