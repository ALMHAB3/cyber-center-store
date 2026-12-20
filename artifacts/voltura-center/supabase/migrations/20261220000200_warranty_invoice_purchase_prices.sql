begin;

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
    new.unit_sale_price_usd := case
      when coalesce(v_discount_percent, 0) > 0
        then ceil(v_price_usd * (100 - v_discount_percent)::numeric / 100)
      else v_price_usd
    end;
  end if;

  new.line_total_usd := new.unit_sale_price_usd * new.quantity;
  return new;
end;
$$;

drop trigger if exists order_items_snapshot_warranty_usd_price on public.order_items;
create trigger order_items_snapshot_warranty_usd_price
  before insert on public.order_items
  for each row execute function public.snapshot_order_item_usd_price();

create or replace function public.capture_order_purchase_exchange_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rate numeric(10, 4);
begin
  if current_setting('app.place_order_payment_choice', true) = 'on'
     and new.payment_exchange_rate_lyd is null then
    select settings.usd_to_lyd
    into v_rate
    from public.store_settings settings
    where settings.id = 1;

    if v_rate > 0 then
      new.payment_exchange_rate_lyd := v_rate;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_capture_purchase_exchange_rate on public.orders;
create trigger orders_capture_purchase_exchange_rate
  before update of payment_currency, payment_total, payment_exchange_rate_lyd
  on public.orders
  for each row execute function public.capture_order_purchase_exchange_rate();

revoke all on function public.snapshot_order_item_usd_price()
  from public, anon, authenticated, service_role;
revoke all on function public.capture_order_purchase_exchange_rate()
  from public, anon, authenticated, service_role;

commit;
