begin;

alter table public.orders
  add column if not exists bundle_discount_lyd integer not null default 0
    check (bundle_discount_lyd >= 0),
  add column if not exists bundle_discount_usd numeric(14, 2) not null default 0
    check (bundle_discount_usd >= 0);

create table public.bundle_offers (
  id bigint generated always as identity primary key,
  name text not null check (char_length(trim(name)) between 2 and 100),
  description text check (description is null or char_length(description) <= 500),
  price_lyd integer not null check (price_lyd > 0),
  price_usd numeric(14, 2) not null check (price_usd > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bundle_offers_date_range_check
    check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create trigger bundle_offers_updated_at
  before update on public.bundle_offers
  for each row execute function public.set_updated_at();

create table public.bundle_offer_items (
  id bigint generated always as identity primary key,
  bundle_id bigint not null references public.bundle_offers (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete restrict,
  variant_id bigint references public.product_variants (id) on delete restrict,
  quantity smallint not null default 1 check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  constraint bundle_offer_items_unique_product unique (bundle_id, product_id)
);

create index bundle_offer_items_product_idx on public.bundle_offer_items (product_id);
create index bundle_offer_active_dates_idx on public.bundle_offers (starts_at, ends_at)
  where is_active;

alter table public.bundle_offers enable row level security;
alter table public.bundle_offer_items enable row level security;

create or replace function public.bundle_offer_is_public(p_bundle_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bundle_offers bo
    where bo.id = p_bundle_id
      and bo.is_active
      and (bo.starts_at is null or bo.starts_at <= now())
      and (bo.ends_at is null or bo.ends_at > now())
      and (select count(*) from public.bundle_offer_items bi where bi.bundle_id = bo.id) >= 2
      and not exists (
        select 1
        from public.bundle_offer_items bi
        left join public.products p on p.id = bi.product_id
        left join public.product_variants pv
          on pv.id = bi.variant_id and pv.product_id = bi.product_id
        where bi.bundle_id = bo.id
          and (
            p.id is null
            or not p.is_active
            or (bi.variant_id is not null and (pv.id is null or not pv.is_active))
          )
      )
  );
$$;

revoke all on function public.bundle_offer_is_public(bigint) from public;
grant execute on function public.bundle_offer_is_public(bigint) to anon, authenticated, service_role;

create policy "bundle offers: public active read"
  on public.bundle_offers for select to anon, authenticated
  using ((select public.is_admin()) or public.bundle_offer_is_public(id));

create policy "bundle offer items: public active read"
  on public.bundle_offer_items for select to anon, authenticated
  using ((select public.is_admin()) or public.bundle_offer_is_public(bundle_id));

grant select on public.bundle_offers, public.bundle_offer_items to anon, authenticated;
grant select, insert, update, delete on public.bundle_offers, public.bundle_offer_items to service_role;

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
  v_total_lyd bigint;
  v_total_usd numeric;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 100
     or char_length(coalesce(p_description, '')) > 500
     or p_price_lyd is null or p_price_lyd <= 0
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

  select count(*), sum(p.sale_price::bigint * item.quantity),
         sum(
           (case
             when p.discount_percent > 0
               then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
             else p.price_usd
           end) * item.quantity
         )
  into v_product_count, v_total_lyd, v_total_usd
  from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer)
  join public.products p on p.id = item.product_id and p.is_active;

  if v_product_count <> jsonb_array_length(p_items)
     or v_product_count <> (select count(distinct item.product_id)
       from jsonb_to_recordset(p_items) as item(product_id bigint, variant_id bigint, quantity integer)) then
    raise exception 'لا يمكن تكرار المنتج داخل الكومبو';
  end if;
  if p_price_lyd >= v_total_lyd or p_price_usd >= v_total_usd then
    raise exception 'سعر الكومبو يجب أن يقل عن مجموع أسعار المنتجات في الدينار والدولار';
  end if;

  if p_id is null then
    insert into public.bundle_offers (
      name, description, price_lyd, price_usd, starts_at, ends_at, is_active, created_by
    )
    values (
      trim(p_name), nullif(trim(coalesce(p_description, '')), ''),
      p_price_lyd, p_price_usd, p_starts_at, p_ends_at, coalesce(p_is_active, true),
      public.current_admin_actor_id()
    )
    returning id into v_id;
  else
    update public.bundle_offers
    set name = trim(p_name),
        description = nullif(trim(coalesce(p_description, '')), ''),
        price_lyd = p_price_lyd,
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
    product_id bigint not null,
    variant_id bigint not null,
    quantity integer not null,
    primary key (product_id, variant_id)
  ) on commit drop;
  truncate table pg_temp._bundle_order_available;
  insert into pg_temp._bundle_order_available (product_id, variant_id, quantity)
  select oi.product_id, coalesce(oi.variant_id, 0), sum(oi.quantity)::integer
  from public.order_items oi
  where oi.order_id = v_order_id and oi.product_id is not null
  group by oi.product_id, coalesce(oi.variant_id, 0);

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
    left join public.product_variants pv
      on pv.id = bi.variant_id and pv.product_id = bi.product_id
    where bo.is_active
      and (bo.starts_at is null or bo.starts_at <= now())
      and (bo.ends_at is null or bo.ends_at > now())
      and (bi.variant_id is null or pv.is_active)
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
     and available.variant_id = coalesce(item.variant_id, 0)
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
      and available.product_id = item.product_id
      and available.variant_id = coalesce(item.variant_id, 0);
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

drop trigger if exists order_items_apply_bundle_offer_discount on public.order_items;
create trigger order_items_apply_bundle_offer_discount
  after insert on public.order_items
  referencing new table as new_bundle_order_items
  for each statement execute function public.apply_bundle_offer_discount();

create or replace function public.place_order_with_city(
  p_items jsonb,
  p_customer_name text,
  p_phone text,
  p_city_id bigint,
  p_city_name text,
  p_address text,
  p_payment_currency text,
  p_payment_method public.payment_method,
  p_notes text default null,
  p_coupon_code text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_currency text := upper(trim(coalesce(p_payment_currency, '')));
  v_result jsonb;
  v_order_id uuid;
  v_order_total integer;
  v_coupon_discount_lyd integer;
  v_bundle_discount_usd numeric(14, 2);
  v_payment_total numeric(14, 2);
  v_payment_rate numeric(10, 4);
  v_usd_items_total numeric(14, 2);
begin
  if v_currency not in ('LYD', 'USD') then
    raise exception 'اختر عملة دفع صحيحة';
  end if;
  if v_currency = 'USD' and p_payment_method <> 'cash'::public.payment_method then
    raise exception 'الدفع بالدولار متاح نقداً فقط';
  end if;
  if v_currency = 'LYD' and p_payment_method::text not in ('cash', 'onepay', 'lypay') then
    raise exception 'طريقة الدفع غير متاحة لهذه العملة';
  end if;

  perform pg_catalog.set_config('app.place_order_payment_choice', 'on', true);
  perform pg_catalog.set_config('app.place_order_payment_currency', v_currency, true);

  v_result := public.place_order_with_city_lyd(
    p_items,
    p_customer_name,
    p_phone,
    p_city_id,
    p_city_name,
    p_address,
    p_payment_method,
    p_notes,
    p_coupon_code
  );
  v_order_id := (v_result ->> 'id')::uuid;

  select o.total, o.coupon_discount, o.bundle_discount_usd
  into v_order_total, v_coupon_discount_lyd, v_bundle_discount_usd
  from public.orders o
  where o.id = v_order_id;

  if v_currency = 'USD' then
    select s.usd_to_lyd
    into v_payment_rate
    from public.store_settings s
    where s.id = 1;

    select coalesce(sum(
      case
        when p.discount_percent > 0
          then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
        else p.price_usd
      end * oi.quantity
    ), 0)
    into v_usd_items_total
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = v_order_id;

    v_usd_items_total := v_usd_items_total - coalesce(v_bundle_discount_usd, 0);
    if v_usd_items_total <= 0 or v_payment_rate is null or v_payment_rate <= 0 then
      raise exception 'تعذر حساب مبلغ الطلب بالدولار';
    end if;

    update public.order_items oi
    set unit_sale_price_usd = case
          when p.discount_percent > 0
            then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
          else p.price_usd
        end,
        line_total_usd = (
          case
            when p.discount_percent > 0
              then ceil(p.price_usd * (100 - p.discount_percent)::numeric / 100)
            else p.price_usd
          end
        ) * oi.quantity
    from public.products p
    where oi.order_id = v_order_id
      and p.id = oi.product_id;

    v_payment_total := round(
      v_usd_items_total - round(coalesce(v_coupon_discount_lyd, 0) / v_payment_rate, 2),
      2
    );
  else
    v_payment_total := v_order_total;
    v_payment_rate := null;
  end if;

  if v_payment_total <= 0 then
    raise exception 'يجب أن يكون مبلغ الطلب أكبر من صفر';
  end if;

  update public.orders
  set payment_currency = v_currency,
      payment_total = v_payment_total,
      payment_exchange_rate_lyd = v_payment_rate
  where id = v_order_id;

  return v_result || jsonb_build_object(
    'total', v_order_total,
    'payment_currency', v_currency,
    'payment_total', v_payment_total
  );
end;
$$;

create or replace function public.order_summary(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'rejection_reason', o.rejection_reason,
    'payment_method', o.payment_method,
    'payment_currency', o.payment_currency,
    'payment_total', o.payment_total,
    'customer_name', o.customer_name,
    'city_name', o.city_name,
    'address', o.address,
    'subtotal', o.subtotal,
    'product_discount', o.product_discount,
    'bundle_discount_lyd', o.bundle_discount_lyd,
    'bundle_discount_usd', o.bundle_discount_usd,
    'coupon_discount', o.coupon_discount,
    'delivery_fee', o.delivery_fee,
    'total', o.total,
    'created_at', o.created_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', oi.product_name,
        'slug', oi.product_slug,
        'image', oi.image_path,
        'quantity', oi.quantity,
        'unit_sale_price', oi.unit_sale_price,
        'line_total', oi.line_total,
        'unit_sale_price_usd', oi.unit_sale_price_usd,
        'line_total_usd', oi.line_total_usd
      ) order by oi.id), '[]'::jsonb)
      from public.order_items oi where oi.order_id = o.id
    )
  )
  from public.orders o
  where o.id = p_order_id;
$$;

notify pgrst, 'reload schema';
commit;
