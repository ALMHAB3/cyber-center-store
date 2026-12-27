begin;

alter table public.products
  add column quantity_offer_tiers jsonb not null default '[]'::jsonb,
  add constraint products_quantity_offer_tiers_array_check
    check (
      case
        when jsonb_typeof(quantity_offer_tiers) = 'array'
          then jsonb_array_length(quantity_offer_tiers) <= 10
        else false
      end
    );

update public.products
set quantity_offer_tiers = jsonb_build_array(
  jsonb_build_object(
    'quantity', quantity_offer_min_quantity,
    'priceUsd', quantity_offer_price_usd
  )
)
where quantity_offer_min_quantity is not null
  and quantity_offer_price_usd is not null;

create or replace function public.sync_product_quantity_offer_tiers()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_offer jsonb;
  v_quantity integer;
  v_price_usd numeric(10, 2);
  v_regular_unit_usd numeric;
  v_seen_quantities integer[] := array[]::integer[];
begin
  if jsonb_typeof(new.quantity_offer_tiers) is distinct from 'array' then
    raise exception 'بيانات عروض الكمية غير صحيحة';
  end if;
  if jsonb_array_length(new.quantity_offer_tiers) > 10 then
    raise exception 'أدخل عشرة عروض كمية أو أقل';
  end if;

  v_regular_unit_usd := case
    when new.discount_percent > 0
      then ceil(new.price_usd * (100 - new.discount_percent)::numeric / 100)
    else new.price_usd
  end;

  for v_offer in
    select entry.value
    from jsonb_array_elements(new.quantity_offer_tiers) as entry(value)
  loop
    if jsonb_typeof(v_offer) <> 'object'
       or jsonb_typeof(v_offer -> 'quantity') <> 'number'
       or jsonb_typeof(v_offer -> 'priceUsd') <> 'number' then
      raise exception 'بيانات عرض الكمية غير صحيحة';
    end if;

    v_quantity := (v_offer ->> 'quantity')::integer;
    v_price_usd := (v_offer ->> 'priceUsd')::numeric;

    if v_quantity not between 2 and 99
       or (v_offer ->> 'quantity')::numeric <> v_quantity
       or v_price_usd <= 0
       or round(v_price_usd, 2) <> v_price_usd
       or v_price_usd >= v_regular_unit_usd * v_quantity
       or v_quantity = any(v_seen_quantities) then
      raise exception 'تحقق من كمية العرض وسعره؛ يجب أن تكون الكميات مختلفة والسعر الإجمالي أقل من السعر العادي';
    end if;

    v_seen_quantities := array_append(v_seen_quantities, v_quantity);
  end loop;

  select (entry.value ->> 'quantity')::smallint,
         (entry.value ->> 'priceUsd')::numeric(10, 2)
  into new.quantity_offer_min_quantity, new.quantity_offer_price_usd
  from jsonb_array_elements(new.quantity_offer_tiers) as entry(value)
  order by (entry.value ->> 'quantity')::integer
  limit 1;

  if not found then
    new.quantity_offer_min_quantity := null;
    new.quantity_offer_price_usd := null;
  end if;

  return new;
end;
$$;

create trigger products_sync_quantity_offer_tiers
before insert or update of quantity_offer_tiers, quantity_offer_min_quantity, quantity_offer_price_usd, price_usd, discount_percent
on public.products
for each row
execute function public.sync_product_quantity_offer_tiers();

revoke all on function public.sync_product_quantity_offer_tiers() from public, anon, authenticated;

grant select (quantity_offer_tiers) on public.products to anon, authenticated;

create or replace function public.calculate_quantity_offer_total(
  p_quantity integer,
  p_regular_unit numeric,
  p_tiers jsonb,
  p_currency text,
  p_rate numeric
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_totals numeric[];
  v_count integer;
  v_offer jsonb;
  v_bundle_quantity integer;
  v_bundle_price numeric;
  v_candidate numeric;
  v_best numeric;
begin
  if p_quantity < 0 or p_quantity > 99 or p_regular_unit < 0
     or p_currency not in ('LYD', 'USD')
     or (p_currency = 'LYD' and p_rate <= 0) then
    raise exception 'بيانات حساب عرض الكمية غير صحيحة';
  end if;

  v_totals := array_fill(0::numeric, array[p_quantity + 1]);
  v_totals[1] := 0;

  for v_count in 1..p_quantity loop
    v_best := v_totals[v_count] + p_regular_unit;
    for v_offer in
      select entry.value
      from jsonb_array_elements(coalesce(p_tiers, '[]'::jsonb)) as entry(value)
    loop
      v_bundle_quantity := (v_offer ->> 'quantity')::integer;
      if v_bundle_quantity > v_count then
        continue;
      end if;

      if p_currency = 'USD' then
        v_bundle_price := (v_offer ->> 'priceUsd')::numeric;
      else
        v_bundle_price := ceil(
          ((v_offer ->> 'priceUsd')::numeric * p_rate) / 5
        ) * 5;
      end if;

      v_candidate := v_totals[v_count - v_bundle_quantity + 1] + v_bundle_price;
      if v_candidate < v_best then
        v_best := v_candidate;
      end if;
    end loop;
    v_totals[v_count + 1] := v_best;
  end loop;

  return v_totals[p_quantity + 1];
end;
$$;

revoke all on function public.calculate_quantity_offer_total(integer, numeric, jsonb, text, numeric)
  from public, anon, authenticated;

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
  v_result jsonb;
  v_order_id uuid;
  v_currency text;
  v_rate numeric(10, 4);
  v_item record;
  v_regular_unit_usd numeric(14, 2);
  v_target_lyd integer;
  v_target_usd numeric(14, 2);
  v_regular_total_lyd integer;
  v_regular_total_usd numeric(14, 2);
  v_item_savings_lyd integer;
  v_item_savings_usd numeric(14, 2);
  v_saved_lyd integer := 0;
  v_saved_usd numeric(14, 2) := 0;
  v_order_total integer;
  v_payment_total numeric(14, 2);
begin
  v_result := public.place_order_with_city_before_quantity_offers(
    p_items,
    p_customer_name,
    p_phone,
    p_city_id,
    p_city_name,
    p_address,
    p_payment_currency,
    p_payment_method,
    p_notes,
    p_coupon_code
  );
  v_order_id := (v_result ->> 'id')::uuid;

  select upper(o.payment_currency), s.usd_to_lyd
  into v_currency, v_rate
  from public.orders o
  cross join public.store_settings s
  where o.id = v_order_id
    and s.id = 1;

  if coalesce(v_rate, 0) <= 0 then
    raise exception 'سعر الصرف غير مضبوط';
  end if;

  for v_item in
    select
      oi.id,
      oi.quantity,
      oi.line_total,
      oi.line_total_usd,
      p.sale_price,
      p.price_usd,
      p.discount_percent,
      p.quantity_offer_tiers
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = v_order_id
      and jsonb_array_length(p.quantity_offer_tiers) > 0
  loop
    v_regular_unit_usd := case
      when v_item.discount_percent > 0
        then ceil(v_item.price_usd * (100 - v_item.discount_percent)::numeric / 100)
      else v_item.price_usd
    end;

    v_target_usd := public.calculate_quantity_offer_total(
      v_item.quantity, v_regular_unit_usd, v_item.quantity_offer_tiers, 'USD', v_rate
    );
    v_target_lyd := public.calculate_quantity_offer_total(
      v_item.quantity, v_item.sale_price, v_item.quantity_offer_tiers, 'LYD', v_rate
    )::integer;

    v_regular_total_lyd := v_item.sale_price * v_item.quantity;
    v_regular_total_usd := v_regular_unit_usd * v_item.quantity;
    v_item_savings_lyd := greatest(0, v_regular_total_lyd - v_target_lyd);
    v_item_savings_usd := greatest(0, v_regular_total_usd - v_target_usd);
    v_item_savings_lyd := least(v_item.line_total, v_item_savings_lyd);
    v_item_savings_usd := least(coalesce(v_item.line_total_usd, v_regular_total_usd), v_item_savings_usd);

    update public.order_items
    set line_total = greatest(0, v_item.line_total - v_item_savings_lyd),
        unit_sale_price = floor(greatest(0, v_item.line_total - v_item_savings_lyd)::numeric / quantity)::integer,
        line_total_usd = greatest(0, coalesce(v_item.line_total_usd, v_regular_total_usd) - v_item_savings_usd),
        unit_sale_price_usd = round(
          greatest(0, coalesce(v_item.line_total_usd, v_regular_total_usd) - v_item_savings_usd) / quantity,
          2
        )
    where id = v_item.id;

    v_saved_lyd := v_saved_lyd + v_item_savings_lyd;
    v_saved_usd := v_saved_usd + v_item_savings_usd;
  end loop;

  if v_saved_lyd > 0 or v_saved_usd > 0 then
    perform pg_catalog.set_config('app.quantity_offer_adjustment', 'on', true);

    update public.orders
    set product_discount = product_discount + v_saved_lyd,
        total = total - v_saved_lyd,
        payment_total = case
          when v_currency = 'USD' then payment_total - v_saved_usd
          else total - v_saved_lyd
        end
    where id = v_order_id
    returning total, payment_total into v_order_total, v_payment_total;

    if coalesce(v_payment_total, 0) <= 0 then
      raise exception 'يجب أن يكون مبلغ الطلب أكبر من صفر';
    end if;

    perform pg_catalog.set_config('app.quantity_offer_adjustment', '', true);
  else
    select o.total, o.payment_total
    into v_order_total, v_payment_total
    from public.orders o
    where o.id = v_order_id;
  end if;

  return v_result || jsonb_build_object(
    'total', v_order_total,
    'payment_total', v_payment_total
  );
end;
$$;

revoke execute on function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) from public;
grant execute on function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
