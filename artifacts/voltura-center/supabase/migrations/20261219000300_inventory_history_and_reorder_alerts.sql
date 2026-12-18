begin;

alter table public.products
  add column if not exists reorder_threshold integer not null default 3
    check (reorder_threshold between 0 and 1000000);

alter table public.products
  add column if not exists is_low_stock boolean
  generated always as (
    is_active and (
      stock = 0
      or (reorder_threshold > 0 and stock <= reorder_threshold)
    )
  ) stored;

create index if not exists products_low_stock_alert_idx
  on public.products (stock, reorder_threshold)
  where is_low_stock;

alter table public.inventory_movements
  add column if not exists actor_id uuid references public.profiles (id) on delete set null;

alter table public.inventory_movements
  drop constraint if exists inventory_movements_source_type_check;
alter table public.inventory_movements
  add constraint inventory_movements_source_type_check
  check (source_type in (
    'opening',
    'purchase',
    'stock_adjustment',
    'external_sale',
    'web_order',
    'order_rejected',
    'order_return'
  ));

create index if not exists inventory_movements_source_ref_idx
  on public.inventory_movements (source_type, source_ref)
  where source_ref is not null;

create or replace function public.track_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta integer;
  v_cost_usd numeric;
  v_rate numeric;
  v_unit_cost_lyd bigint;
  v_value_override text;
  v_value_delta bigint;
begin
  if tg_op = 'INSERT' then
    v_delta := new.stock;
  else
    v_delta := new.stock - old.stock;
  end if;
  if v_delta = 0 then return new; end if;

  select pc.cost_usd, ss.usd_to_lyd
    into v_cost_usd, v_rate
  from public.products p
  left join public.product_costs pc on pc.product_id = p.id
  cross join public.store_settings ss
  where p.id = new.id and ss.id = 1;
  v_unit_cost_lyd := round(coalesce(v_cost_usd, 0) * coalesce(v_rate, 1))::bigint;
  v_value_override := nullif(current_setting('app.inventory_value_delta_lyd', true), '');
  v_value_delta := case
    when v_value_override is null then v_delta::bigint * v_unit_cost_lyd
    else v_value_override::bigint
  end;

  insert into public.inventory_movements (
    product_id, effective_on, quantity_delta, value_delta_lyd,
    source_type, source_ref, unit_cost_lyd, actor_id
  ) values (
    new.id,
    coalesce(nullif(current_setting('app.inventory_effective_on', true), '')::date, current_date),
    v_delta,
    v_value_delta,
    coalesce(nullif(current_setting('app.inventory_source', true), ''), 'stock_adjustment'),
    nullif(current_setting('app.inventory_ref', true), ''),
    v_unit_cost_lyd,
    public.current_admin_actor_id()
  );
  return new;
end;
$$;

drop trigger if exists products_track_inventory_movement on public.products;
create trigger products_track_inventory_movement
  after insert on public.products
  for each row
  execute function public.track_inventory_movement();

drop trigger if exists products_track_inventory_movement_update on public.products;
create trigger products_track_inventory_movement_update
  after update of stock on public.products
  for each row
  when (old.stock is distinct from new.stock)
  execute function public.track_inventory_movement();

create or replace function public.set_order_inventory_movement_context()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform set_config('app.inventory_source', 'web_order', true);
    perform set_config('app.inventory_ref', new.id::text, true);
    perform set_config('app.inventory_effective_on', current_date::text, true);
  elsif new.status is distinct from old.status then
    if new.status::text = 'rejected' then
      perform set_config('app.inventory_source', 'order_rejected', true);
      perform set_config('app.inventory_ref', new.id::text, true);
      perform set_config('app.inventory_effective_on', current_date::text, true);
    elsif new.status::text = 'not_delivered' then
      perform set_config('app.inventory_source', 'order_return', true);
      perform set_config('app.inventory_ref', new.id::text, true);
      perform set_config('app.inventory_effective_on', current_date::text, true);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_inventory_movement_context_insert on public.orders;
create trigger orders_inventory_movement_context_insert
  before insert on public.orders
  for each row execute function public.set_order_inventory_movement_context();

drop trigger if exists orders_inventory_movement_context_return on public.orders;
create trigger orders_inventory_movement_context_return
  before update of status on public.orders
  for each row execute function public.set_order_inventory_movement_context();

commit;
