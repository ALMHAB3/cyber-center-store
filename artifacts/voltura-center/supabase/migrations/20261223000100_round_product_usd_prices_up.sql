begin;

alter table public.products
  drop constraint if exists products_quantity_offer_valid;

alter table public.products
  add constraint products_quantity_offer_valid check (
    (
      quantity_offer_min_quantity is null
      and quantity_offer_price_usd is null
    )
    or (
      quantity_offer_min_quantity between 2 and 99
      and quantity_offer_price_usd > 0
      and quantity_offer_price_usd < (
        ceil(price_usd * (100 - discount_percent)::numeric / 100)
      ) * quantity_offer_min_quantity
    )
  );

do $$
declare
  v_function regprocedure;
  v_definition text;
  v_updated text;
begin
  foreach v_function in array array[
    'public.admin_save_bundle_offer(bigint,text,text,integer,numeric,timestamp with time zone,timestamp with time zone,boolean,jsonb)'::regprocedure,
    'public.apply_bundle_offer_discount()'::regprocedure,
    'public.place_order_with_city_before_quantity_offers(jsonb,text,text,bigint,text,text,text,public.payment_method,text,text)'::regprocedure
  ]
  loop
    select pg_catalog.pg_get_functiondef(v_function) into v_definition;
    v_updated := replace(v_definition, 'else p.price_usd', 'else ceil(p.price_usd)');
    if v_updated = v_definition then
      raise exception 'Could not update USD product pricing in function %', v_function;
    end if;
    execute v_updated;
  end loop;

  v_function := 'public.sync_product_quantity_offer_tiers()'::regprocedure;
  select pg_catalog.pg_get_functiondef(v_function) into v_definition;
  v_updated := replace(v_definition, 'else new.price_usd', 'else ceil(new.price_usd)');
  if v_updated = v_definition then
    raise exception 'Could not update quantity-offer validation pricing';
  end if;
  execute v_updated;

  v_function := 'public.place_order_with_city(jsonb,text,text,bigint,text,text,text,public.payment_method,text,text)'::regprocedure;
  select pg_catalog.pg_get_functiondef(v_function) into v_definition;

  v_updated := replace(v_definition, 'else v_item.price_usd', 'else ceil(v_item.price_usd)');
  if v_updated = v_definition then
    raise exception 'Could not update checkout USD product pricing';
  end if;

  v_definition := v_updated;
  v_updated := replace(
    v_definition,
    '  for v_item in' || chr(10),
    '  perform pg_catalog.set_config(''app.quantity_offer_adjustment'', ''on'', true);' || chr(10) ||
    '  for v_item in' || chr(10)
  );
  if v_updated = v_definition then
    raise exception 'Could not protect quantity-offer line totals during checkout';
  end if;

  v_definition := v_updated;
  v_updated := replace(
    v_definition,
    'if v_saved_lyd > 0 or v_saved_usd > 0 then',
    'perform pg_catalog.set_config(''app.quantity_offer_adjustment'', '''', true);' || chr(10) ||
    'if v_saved_lyd > 0 or v_saved_usd > 0 then'
  );
  if v_updated = v_definition then
    raise exception 'Could not restore checkout adjustment guard after quantity pricing';
  end if;

  v_definition := v_updated;
  v_updated := replace(
    v_definition,
    '  return v_result || jsonb_build_object(',
    '  if v_currency = ''USD'' then' || chr(10) ||
    '    select round(' ||
    '      coalesce(sum(oi.line_total_usd), 0)' ||
    '      - coalesce(o.bundle_discount_usd, 0)' ||
    '      - round(coalesce(o.coupon_discount, 0)::numeric / v_rate, 2),' ||
    '      2' ||
    '    )' || chr(10) ||
    '    into v_payment_total' || chr(10) ||
    '    from public.orders o' || chr(10) ||
    '    left join public.order_items oi on oi.order_id = o.id' || chr(10) ||
    '    where o.id = v_order_id' || chr(10) ||
    '    group by o.bundle_discount_usd, o.coupon_discount;' || chr(10) ||
    '    if coalesce(v_payment_total, 0) <= 0 then' || chr(10) ||
    '      raise exception ''يجب أن يكون مبلغ الطلب أكبر من صفر'';' || chr(10) ||
    '    end if;' || chr(10) ||
    '    update public.orders set payment_total = v_payment_total where id = v_order_id;' || chr(10) ||
    '  end if;' || chr(10) || chr(10) ||
    '  return v_result || jsonb_build_object('
  );
  if v_updated = v_definition then
    raise exception 'Could not recalculate the final USD checkout total';
  end if;
  execute v_updated;
end;
$$;

create or replace function public.snapshot_order_item_usd_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_price_usd numeric(10, 2);
  v_discount_percent integer;
begin
  if new.product_id is null then
    return new;
  end if;

  select product.price_usd, product.discount_percent
  into v_price_usd, v_discount_percent
  from public.products product
  where product.id = new.product_id;

  if not found then
    return new;
  end if;

  if new.unit_sale_price_usd is null then
    new.unit_sale_price_usd := ceil(v_price_usd * (100 - v_discount_percent)::numeric / 100);
  end if;

  new.line_total_usd := new.unit_sale_price_usd * new.quantity;
  return new;
end;
$$;

create or replace function public.round_order_item_usd_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_price_usd numeric(10, 2);
  v_discount_percent integer;
begin
  if coalesce(current_setting('app.place_order_payment_choice', true), '') <> 'on'
     or coalesce(current_setting('app.quantity_offer_adjustment', true), '') = 'on'
     or new.product_id is null then
    return new;
  end if;

  select product.price_usd, product.discount_percent
  into v_price_usd, v_discount_percent
  from public.products product
  where product.id = new.product_id;

  if not found then
    return new;
  end if;

  new.unit_sale_price_usd := ceil(v_price_usd * (100 - v_discount_percent)::numeric / 100);
  new.line_total_usd := new.unit_sale_price_usd * new.quantity;
  return new;
end;
$$;

drop trigger if exists order_items_round_usd_price on public.order_items;
create trigger order_items_round_usd_price
  before update of unit_sale_price_usd, line_total_usd
  on public.order_items
  for each row execute function public.round_order_item_usd_price();

revoke all on function public.round_order_item_usd_price()
  from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
