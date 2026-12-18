begin;

-- Apply the same whole-dollar ceiling to the authoritative USD checkout totals
-- that the storefront uses to display discounted product prices.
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

  select o.total, o.coupon_discount
  into v_order_total, v_coupon_discount_lyd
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
    'payment_currency', v_currency,
    'payment_total', v_payment_total
  );
end;
$$;

notify pgrst, 'reload schema';
commit;
