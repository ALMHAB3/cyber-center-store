begin;

create or replace function public.place_order_with_city(
  p_items jsonb,
  p_customer_name text,
  p_phone text,
  p_city_id bigint,
  p_city_name text,
  p_address text,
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
  v_user uuid := auth.uid();
  v_item record;
  v_product public.products;
  v_variant public.product_variants;
  v_city public.cities;
  v_order_city_id bigint;
  v_order_city_name text;
  v_coupon public.coupons;
  v_order_id uuid;
  v_order_number text;
  v_subtotal integer := 0;
  v_sale_total integer := 0;
  v_cost_total integer := 0;
  v_coupon_discount integer := 0;
  v_total integer;
  v_count integer;
  v_phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_rate numeric := (select usd_to_lyd from public.store_settings where id = 1);
  v_has_variants boolean;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'السلة فارغة';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'عدد المنتجات في الطلب كبير جداً';
  end if;
  if coalesce(trim(p_customer_name), '') = ''
     or coalesce(trim(p_phone), '') = ''
     or coalesce(trim(p_city_name), '') = ''
     or coalesce(trim(p_address), '') = '' then
    raise exception 'الرجاء إكمال بيانات التوصيل';
  end if;
  if char_length(p_customer_name) > 80
     or char_length(p_city_name) > 80
     or char_length(p_address) > 300
     or char_length(coalesce(p_notes, '')) > 500
     or char_length(coalesce(p_coupon_code, '')) > 40
     or char_length(p_phone) > 20
     or length(v_phone_digits) < 9 then
    raise exception 'بيانات الطلب غير صالحة';
  end if;
  if (select count(*) from public.orders
      where status = 'pending'
        and created_at > now() - interval '24 hours'
        and regexp_replace(phone, '\D', '', 'g') like '%' || right(v_phone_digits, 9)) >= 3 then
    raise exception 'لديك 3 طلبات بانتظار التأكيد. تواصل معنا على واتساب لتأكيدها قبل طلب جديد';
  end if;

  if p_city_id is not null then
    select * into v_city from public.cities where id = p_city_id and is_active;
    if not found then
      raise exception 'المدينة المختارة غير متاحة للتوصيل';
    end if;
    v_order_city_id := v_city.id;
    v_order_city_name := v_city.name;
  else
    select id, name into v_order_city_id, v_order_city_name
    from public.cities
    where is_active and lower(trim(name)) = lower(trim(p_city_name))
    order by sort_order
    limit 1;
    if not found then
      v_order_city_id := null;
      v_order_city_name := trim(p_city_name);
    end if;
  end if;

  create temporary table if not exists pg_temp._order_lines (
    product_id bigint not null,
    variant_id bigint not null default 0,
    quantity integer,
    primary key (product_id, variant_id)
  ) on commit drop;
  truncate pg_temp._order_lines;
  insert into pg_temp._order_lines (product_id, variant_id, quantity)
  select (e ->> 'product_id')::bigint,
         coalesce(nullif(e ->> 'variant_id', '')::bigint, 0),
         sum((e ->> 'quantity')::integer)
  from jsonb_array_elements(p_items) e
  group by 1, 2;

  if exists (select 1 from pg_temp._order_lines where quantity is null or quantity < 1 or quantity > 99) then
    raise exception 'كمية غير صالحة';
  end if;

  for v_item in select * from pg_temp._order_lines order by product_id, variant_id loop
    select * into v_product from public.products where id = v_item.product_id for update;
    if not found or not v_product.is_active then
      raise exception 'أحد المنتجات لم يعد متوفراً';
    end if;

    if v_item.variant_id > 0 then
      select * into v_variant
      from public.product_variants
      where id = v_item.variant_id and product_id = v_item.product_id and is_active
      for update;
      if not found then
        raise exception 'اللون المختار لم يعد متوفراً للشراء';
      end if;
      if v_variant.stock < v_item.quantity then
        raise exception 'الكمية المطلوبة من لون "%" غير متوفرة (المتوفر: %)', v_variant.color_name, v_variant.stock;
      end if;
    else
      select exists (
        select 1 from public.product_variants
        where product_id = v_item.product_id and is_active
      ) into v_has_variants;
      if v_has_variants and v_product.unassigned_stock < v_item.quantity then
        raise exception 'اختر لون المنتج قبل إتمام الطلب';
      end if;
      if v_product.unassigned_stock < v_item.quantity then
        raise exception 'الكمية المطلوبة من "%" غير متوفرة (المتوفر: %)', v_product.name, v_product.unassigned_stock;
      end if;
    end if;

    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
    v_sale_total := v_sale_total + v_product.sale_price * v_item.quantity;
    v_cost_total := v_cost_total
      + round(coalesce((select cost_usd from public.product_costs where product_id = v_product.id), 0) * v_rate)::integer * v_item.quantity;
  end loop;

  if coalesce(trim(p_coupon_code), '') <> '' then
    select * into v_coupon from public.coupons where code = upper(trim(p_coupon_code)) for update;
    if not found or not v_coupon.is_active
       or (v_coupon.starts_at is not null and now() < v_coupon.starts_at)
       or (v_coupon.expires_at is not null and now() > v_coupon.expires_at)
       or (v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit)
       or v_sale_total < v_coupon.min_subtotal then
      raise exception 'كود الخصم غير صالح لهذا الطلب';
    end if;
    v_coupon_discount := public.coupon_discount_for(v_coupon, v_sale_total);
    update public.coupons set used_count = used_count + 1 where id = v_coupon.id;
  end if;

  -- Delivery is quoted separately because city fees are not currently calculated.
  v_total := v_sale_total - v_coupon_discount;

  insert into public.orders (
    user_id, payment_method, customer_name, phone, city_id, city_name, address, notes,
    subtotal, product_discount, coupon_id, coupon_code, coupon_discount, delivery_fee, total
  ) values (
    v_user, p_payment_method, trim(p_customer_name), trim(p_phone), v_order_city_id, v_order_city_name, trim(p_address),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_subtotal, v_subtotal - v_sale_total, v_coupon.id, v_coupon.code, v_coupon_discount, 0, v_total
  )
  returning id, order_number into v_order_id, v_order_number;

  insert into public.order_costs (order_id, cost_total) values (v_order_id, v_cost_total);

  with inserted as (
    insert into public.order_items (
      order_id, product_id, variant_id, product_name, product_slug, image_path,
      unit_price, unit_sale_price, quantity, line_total
    )
    select v_order_id, p.id, nullif(l.variant_id, 0),
           p.name || case when v.id is not null then ' — ' || v.color_name else '' end,
           p.slug,
           coalesce(v.image_path, (
             select pi.path from public.product_images pi
             where pi.product_id = p.id order by pi.sort_order, pi.id limit 1
           )),
           p.price, p.sale_price, l.quantity, p.sale_price * l.quantity
    from pg_temp._order_lines l
    join public.products p on p.id = l.product_id
    left join public.product_variants v on v.id = nullif(l.variant_id, 0)
    returning id, product_id
  )
  insert into public.order_item_costs (order_item_id, unit_cost)
  select i.id, round(coalesce(pc.cost_usd, 0) * v_rate)::integer
  from inserted i left join public.product_costs pc on pc.product_id = i.product_id;

  update public.product_variants v
  set stock = v.stock - l.quantity
  from pg_temp._order_lines l
  where l.variant_id > 0 and v.id = l.variant_id;

  update public.products p
  set unassigned_stock = p.unassigned_stock - l.quantity
  from pg_temp._order_lines l
  where l.product_id = p.id and l.variant_id = 0;

  update public.products p
  set sold_count = p.sold_count + totals.quantity
  from (
    select product_id, sum(quantity)::integer as quantity
    from pg_temp._order_lines group by product_id
  ) totals
  where p.id = totals.product_id;

  select count(*)::integer into v_count from pg_temp._order_lines;

  if v_user is not null then
    delete from public.cart_items ci
    using public.carts c
    where ci.cart_id = c.id and c.user_id = v_user;
  end if;

  return jsonb_build_object('id', v_order_id, 'order_number', v_order_number, 'total', v_total, 'items', v_count);
end;
$$;

revoke execute on function public.place_order_with_city(jsonb, text, text, bigint, text, text, public.payment_method, text, text) from public;
grant execute on function public.place_order_with_city(jsonb, text, text, bigint, text, text, public.payment_method, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
