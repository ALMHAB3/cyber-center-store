begin;

alter table public.products
  add column quantity_offer_min_quantity smallint,
  add column quantity_offer_price_usd numeric(10, 2),
  add constraint products_quantity_offer_valid check (
    (
      quantity_offer_min_quantity is null
      and quantity_offer_price_usd is null
    )
    or (
      quantity_offer_min_quantity between 2 and 99
      and quantity_offer_price_usd > 0
      and quantity_offer_price_usd < (
        case
          when discount_percent > 0
            then ceil(price_usd * (100 - discount_percent)::numeric / 100)
          else price_usd
        end
      ) * quantity_offer_min_quantity
    )
  );

create or replace function public.guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
       new.total,
       new.subtotal,
       new.product_discount,
       new.coupon_discount,
       new.delivery_fee,
       new.user_id,
       new.order_number
     )
     is distinct from
     (
       old.total,
       old.subtotal,
       old.product_discount,
       old.coupon_discount,
       old.delivery_fee,
       old.user_id,
       old.order_number
     )
     and coalesce(current_setting('app.quantity_offer_adjustment', true), '') <> 'on' then
    raise exception 'لا يمكن تعديل مبالغ الطلب بعد إنشائه';
  end if;

  if old.status in (
    'rejected'::public.order_status,
    'delivered'::public.order_status,
    'not_delivered'::public.order_status
  ) and new.status is distinct from old.status then
    raise exception 'حالة الطلب نهائية ولا يمكن تغييرها';
  end if;

  if new.status is distinct from old.status then
    if old.status = 'pending'::public.order_status
       and new.status not in (
         'confirmed'::public.order_status,
         'rejected'::public.order_status
       ) then
      raise exception 'اقبل الطلب أو ارفضه أولاً';
    elsif old.status = 'confirmed'::public.order_status
       and new.status <> 'processing'::public.order_status then
      raise exception 'علّم الطلب بأنه تم تجهيزه أولاً';
    elsif old.status = 'processing'::public.order_status
       and new.status <> 'shipped'::public.order_status then
      raise exception 'حدّث الطلب إلى جاري التوصيل أولاً';
    elsif old.status = 'shipped'::public.order_status
       and new.status not in (
         'delivered'::public.order_status,
         'not_delivered'::public.order_status
       ) then
      raise exception 'اختر تم التسليم أو لم يتم التسليم';
    end if;
  end if;

  if new.status = 'rejected'::public.order_status
     and old.status is distinct from new.status then
    if old.status is distinct from 'pending'::public.order_status then
      raise exception 'يمكن رفض الطلب قبل تأكيده فقط';
    end if;
    if char_length(trim(coalesce(new.rejection_reason, ''))) = 0 then
      raise exception 'أدخل سبب رفض الطلب';
    end if;
  elsif new.status <> 'rejected'::public.order_status then
    new.rejection_reason := null;
  end if;

  if old.status = 'rejected'::public.order_status
     and new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'لا يمكن تغيير سبب رفض طلب نهائي';
  end if;

  return new;
end;
$$;

alter function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) rename to place_order_with_city_before_quantity_offers;

revoke execute on function public.place_order_with_city_before_quantity_offers(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) from public, anon, authenticated;

create function public.place_order_with_city(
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
  v_groups integer;
  v_remainder integer;
  v_target_lyd integer;
  v_target_usd numeric(14, 2);
  v_new_line_lyd integer;
  v_new_line_usd numeric(14, 2);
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
      p.quantity_offer_min_quantity,
      p.quantity_offer_price_usd
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = v_order_id
      and p.quantity_offer_min_quantity is not null
      and p.quantity_offer_price_usd is not null
      and oi.quantity >= p.quantity_offer_min_quantity
  loop
    v_regular_unit_usd := case
      when v_item.discount_percent > 0
        then ceil(v_item.price_usd * (100 - v_item.discount_percent)::numeric / 100)
      else v_item.price_usd
    end;
    v_groups := floor(v_item.quantity::numeric / v_item.quantity_offer_min_quantity)::integer;
    v_remainder := v_item.quantity % v_item.quantity_offer_min_quantity;
    v_target_usd := v_groups * v_item.quantity_offer_price_usd
      + v_remainder * v_regular_unit_usd;
    v_target_lyd := (
      v_groups * ceil((v_item.quantity_offer_price_usd * v_rate) / 5) * 5
      + v_remainder * v_item.sale_price
    )::integer;

    v_regular_total_lyd := v_item.sale_price * v_item.quantity;
    v_regular_total_usd := v_regular_unit_usd * v_item.quantity;
    v_item_savings_lyd := greatest(0, v_regular_total_lyd - v_target_lyd);
    v_item_savings_usd := greatest(0, v_regular_total_usd - v_target_usd);
    v_item_savings_lyd := least(v_item.line_total, v_item_savings_lyd);
    v_item_savings_usd := least(coalesce(v_item.line_total_usd, v_regular_total_usd), v_item_savings_usd);
    v_new_line_lyd := greatest(0, v_item.line_total - v_item_savings_lyd);
    v_new_line_usd := greatest(0, coalesce(v_item.line_total_usd, v_regular_total_usd) - v_item_savings_usd);
    v_saved_lyd := v_saved_lyd + v_item_savings_lyd;
    v_saved_usd := v_saved_usd + v_item_savings_usd;

    update public.order_items
    set line_total = v_new_line_lyd,
        unit_sale_price = floor(v_new_line_lyd::numeric / quantity)::integer,
        line_total_usd = v_new_line_usd,
        unit_sale_price_usd = round(v_new_line_usd / quantity, 2)
    where id = v_item.id;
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
