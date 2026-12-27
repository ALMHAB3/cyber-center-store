begin;

alter table public.orders
  add column payment_currency text not null default 'LYD',
  add column payment_total numeric(14, 2) not null default 0,
  add column payment_exchange_rate_lyd numeric(10, 4);

update public.orders
set payment_total = total;

alter table public.orders
  add constraint orders_payment_currency_check
    check (payment_currency in ('LYD', 'USD')),
  add constraint orders_payment_total_check
    check (payment_total >= 0),
  add constraint orders_payment_exchange_rate_check
    check (payment_exchange_rate_lyd is null or payment_exchange_rate_lyd > 0),
  add constraint orders_payment_currency_method_check
    check (
      (payment_currency = 'LYD' and payment_method::text in ('cash', 'bank_transfer', 'onepay', 'lypay'))
      or (payment_currency = 'USD' and payment_method::text = 'cash')
    );

alter table public.order_items
  add column unit_sale_price_usd numeric(10, 2),
  add column line_total_usd numeric(14, 2);

create or replace function public.guard_order_payment_currency()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.place_order_payment_choice', true) is distinct from 'on' then
    if tg_op = 'INSERT' then
      raise exception 'لا يمكن تعديل عملة الدفع أو مبلغها مباشرة';
    elsif (new.payment_currency, new.payment_total, new.payment_exchange_rate_lyd)
          is distinct from
          (old.payment_currency, old.payment_total, old.payment_exchange_rate_lyd) then
      raise exception 'لا يمكن تعديل عملة الدفع أو مبلغها مباشرة';
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_payment_currency_guard
before insert or update of payment_currency, payment_total, payment_exchange_rate_lyd
on public.orders
for each row execute function public.guard_order_payment_currency();

alter function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, public.payment_method, text, text
) rename to place_order_with_city_lyd;

revoke execute on function public.place_order_with_city_lyd(
  jsonb, text, text, bigint, text, text, public.payment_method, text, text
) from public, anon, authenticated;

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

    select coalesce(sum(round(p.price_usd * (100 - p.discount_percent)::numeric / 100, 2) * oi.quantity), 0)
    into v_usd_items_total
    from public.order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = v_order_id;

    if v_usd_items_total <= 0 or v_payment_rate is null or v_payment_rate <= 0 then
      raise exception 'تعذر حساب مبلغ الطلب بالدولار';
    end if;

    update public.order_items oi
    set unit_sale_price_usd = round(p.price_usd * (100 - p.discount_percent)::numeric / 100, 2),
        line_total_usd = round(p.price_usd * (100 - p.discount_percent)::numeric / 100, 2) * oi.quantity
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

revoke execute on function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) from public;
grant execute on function public.place_order_with_city(
  jsonb, text, text, bigint, text, text, text, public.payment_method, text, text
) to anon, authenticated;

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
