create type public.accounting_expense_type as enum ('operating', 'salary');

create table public.accounting_suppliers (
  id bigint generated always as identity primary key,
  name text not null check (char_length(trim(name)) between 2 and 160),
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index accounting_suppliers_name_unique
  on public.accounting_suppliers (lower(trim(name)));

create trigger accounting_suppliers_updated_at
  before update on public.accounting_suppliers
  for each row execute function public.set_updated_at();

create table public.inventory_receipts (
  id uuid primary key default gen_random_uuid(),
  supplier_id bigint not null references public.accounting_suppliers (id) on delete restrict,
  invoice_ref text,
  received_on date not null,
  goods_cost_lyd bigint not null check (goods_cost_lyd >= 0),
  shipping_cost_lyd bigint not null default 0 check (shipping_cost_lyd >= 0),
  customs_cost_lyd bigint not null default 0 check (customs_cost_lyd >= 0),
  total_cost_lyd bigint not null check (total_cost_lyd = goods_cost_lyd + shipping_cost_lyd + customs_cost_lyd),
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index inventory_receipts_supplier_date_idx on public.inventory_receipts (supplier_id, received_on desc);
create index inventory_receipts_date_idx on public.inventory_receipts (received_on desc);

create table public.inventory_receipt_items (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.inventory_receipts (id) on delete restrict,
  product_id bigint not null references public.products (id) on delete restrict,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_cost_lyd bigint not null check (unit_cost_lyd >= 0),
  landed_cost_lyd bigint not null check (landed_cost_lyd >= 0)
);
create index inventory_receipt_items_receipt_idx on public.inventory_receipt_items (receipt_id);
create index inventory_receipt_items_product_idx on public.inventory_receipt_items (product_id);

create table public.supplier_payments (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.inventory_receipts (id) on delete restrict,
  amount_lyd bigint not null check (amount_lyd > 0),
  paid_on date not null,
  payment_method public.payment_method not null,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index supplier_payments_receipt_date_idx on public.supplier_payments (receipt_id, paid_on);

create table public.accounting_expense_templates (
  id bigint generated always as identity primary key,
  title text not null check (char_length(trim(title)) between 2 and 160),
  expense_type public.accounting_expense_type not null default 'operating',
  category text not null check (char_length(trim(category)) between 2 and 80),
  amount_lyd bigint not null check (amount_lyd > 0),
  day_of_month smallint not null default 1 check (day_of_month between 1 and 31),
  starts_on date not null,
  ends_on date,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index accounting_expense_templates_active_idx on public.accounting_expense_templates (is_active);
create trigger accounting_expense_templates_updated_at
  before update on public.accounting_expense_templates
  for each row execute function public.set_updated_at();

create table public.accounting_expenses (
  id bigint generated always as identity primary key,
  expense_type public.accounting_expense_type not null default 'operating',
  category text not null check (char_length(trim(category)) between 2 and 80),
  description text not null check (char_length(trim(description)) between 2 and 240),
  amount_lyd bigint not null check (amount_lyd > 0),
  incurred_on date not null,
  template_id bigint references public.accounting_expense_templates (id) on delete set null,
  period_month date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (period_month is null or extract(day from period_month) = 1),
  unique (template_id, period_month)
);
create index accounting_expenses_date_idx on public.accounting_expenses (incurred_on desc);
create index accounting_expenses_type_date_idx on public.accounting_expenses (expense_type, incurred_on desc);

create table public.accounting_expense_payments (
  id bigint generated always as identity primary key,
  expense_id bigint not null references public.accounting_expenses (id) on delete restrict,
  amount_lyd bigint not null check (amount_lyd > 0),
  paid_on date not null,
  payment_method public.payment_method not null,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index accounting_expense_payments_expense_date_idx on public.accounting_expense_payments (expense_id, paid_on);

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete restrict,
  effective_on date not null default current_date,
  quantity_delta integer not null check (quantity_delta <> 0),
  value_delta_lyd bigint not null,
  source_type text not null check (source_type in ('opening', 'purchase', 'stock_adjustment')),
  source_ref text,
  unit_cost_lyd bigint not null default 0 check (unit_cost_lyd >= 0),
  created_at timestamptz not null default now()
);
create index inventory_movements_date_product_idx on public.inventory_movements (effective_on, product_id);

create table public.accounting_opening_balances (
  id smallint primary key default 1 check (id = 1),
  as_of_date date not null,
  cash_lyd bigint not null default 0 check (cash_lyd >= 0),
  bank_lyd bigint not null default 0 check (bank_lyd >= 0),
  receivables_lyd bigint not null default 0 check (receivables_lyd >= 0),
  other_liabilities_lyd bigint not null default 0 check (other_liabilities_lyd >= 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.zakat_assessments (
  id bigint generated always as identity primary key,
  assessment_date date not null,
  haul_start_date date not null,
  nisab_lyd bigint not null check (nisab_lyd > 0),
  cash_lyd bigint not null check (cash_lyd >= 0),
  bank_lyd bigint not null check (bank_lyd >= 0),
  receivables_lyd bigint not null check (receivables_lyd >= 0),
  inventory_value_lyd bigint not null check (inventory_value_lyd >= 0),
  supplier_payables_lyd bigint not null check (supplier_payables_lyd >= 0),
  unpaid_expenses_lyd bigint not null check (unpaid_expenses_lyd >= 0),
  other_liabilities_lyd bigint not null check (other_liabilities_lyd >= 0),
  net_zakatable_lyd bigint not null,
  haul_complete boolean not null,
  zakat_due_lyd bigint not null check (zakat_due_lyd >= 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index zakat_assessments_date_idx on public.zakat_assessments (assessment_date desc, created_at desc);

create table public.accounting_audit_log (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index accounting_audit_log_entity_idx on public.accounting_audit_log (entity_type, entity_id, created_at desc);

alter table public.accounting_suppliers enable row level security;
alter table public.inventory_receipts enable row level security;
alter table public.inventory_receipt_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.accounting_expense_templates enable row level security;
alter table public.accounting_expenses enable row level security;
alter table public.accounting_expense_payments enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.accounting_opening_balances enable row level security;
alter table public.zakat_assessments enable row level security;
alter table public.accounting_audit_log enable row level security;

create policy "accounting_suppliers: admin" on public.accounting_suppliers
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "inventory_receipts: admin read" on public.inventory_receipts
  for select to authenticated using ((select public.is_admin()));
create policy "inventory_receipt_items: admin read" on public.inventory_receipt_items
  for select to authenticated using ((select public.is_admin()));
create policy "supplier_payments: admin read" on public.supplier_payments
  for select to authenticated using ((select public.is_admin()));
create policy "accounting_expense_templates: admin" on public.accounting_expense_templates
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "accounting_expenses: admin read and create" on public.accounting_expenses
  for select to authenticated using ((select public.is_admin()));
create policy "accounting_expenses: admin create" on public.accounting_expenses
  for insert to authenticated with check ((select public.is_admin()));
create policy "accounting_expense_payments: admin read" on public.accounting_expense_payments
  for select to authenticated using ((select public.is_admin()));
create policy "inventory_movements: admin read" on public.inventory_movements
  for select to authenticated using ((select public.is_admin()));
create policy "accounting_opening_balances: admin" on public.accounting_opening_balances
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "zakat_assessments: admin read" on public.zakat_assessments
  for select to authenticated using ((select public.is_admin()));
create policy "accounting_audit_log: admin read" on public.accounting_audit_log
  for select to authenticated using ((select public.is_admin()));

grant select, insert, update on public.accounting_suppliers, public.accounting_expense_templates, public.accounting_opening_balances to authenticated;
grant select, insert on public.accounting_expenses to authenticated;
grant select on public.inventory_receipts, public.inventory_receipt_items, public.supplier_payments,
  public.accounting_expense_payments, public.inventory_movements, public.zakat_assessments, public.accounting_audit_log to authenticated;
revoke all on public.accounting_suppliers, public.inventory_receipts, public.inventory_receipt_items,
  public.supplier_payments, public.accounting_expense_templates, public.accounting_expenses,
  public.accounting_expense_payments, public.inventory_movements, public.accounting_opening_balances,
  public.zakat_assessments, public.accounting_audit_log from anon;

create or replace function public.log_accounting_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'receipt_id', v_old ->> 'receipt_id', 'unknown');
  insert into public.accounting_audit_log (entity_type, entity_id, action, old_data, new_data, actor_id)
  values (tg_table_name, v_id, tg_op, v_old, v_new, auth.uid());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger accounting_suppliers_audit
  after insert or update or delete on public.accounting_suppliers
  for each row execute function public.log_accounting_change();
create trigger inventory_receipts_audit
  after insert or update or delete on public.inventory_receipts
  for each row execute function public.log_accounting_change();
create trigger inventory_receipt_items_audit
  after insert or update or delete on public.inventory_receipt_items
  for each row execute function public.log_accounting_change();
create trigger supplier_payments_audit
  after insert or update or delete on public.supplier_payments
  for each row execute function public.log_accounting_change();
create trigger accounting_expense_templates_audit
  after insert or update or delete on public.accounting_expense_templates
  for each row execute function public.log_accounting_change();
create trigger accounting_expenses_audit
  after insert or update or delete on public.accounting_expenses
  for each row execute function public.log_accounting_change();
create trigger accounting_expense_payments_audit
  after insert or update or delete on public.accounting_expense_payments
  for each row execute function public.log_accounting_change();
create trigger accounting_opening_balances_audit
  after insert or update or delete on public.accounting_opening_balances
  for each row execute function public.log_accounting_change();

create or replace function public.track_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta integer := new.stock - old.stock;
  v_cost_usd numeric;
  v_rate numeric;
  v_unit_cost_lyd bigint;
  v_value_override text;
  v_value_delta bigint;
begin
  if v_delta = 0 then return new; end if;
  select pc.cost_usd, ss.usd_to_lyd
    into v_cost_usd, v_rate
  from public.products p
  left join public.product_costs pc on pc.product_id = p.id
  cross join public.store_settings ss
  where p.id = new.id and ss.id = 1;
  v_unit_cost_lyd := round(coalesce(v_cost_usd, 0) * coalesce(v_rate, 1))::bigint;
  v_value_override := nullif(current_setting('app.inventory_value_delta_lyd', true), '');
  v_value_delta := case when v_value_override is null then v_delta::bigint * v_unit_cost_lyd else v_value_override::bigint end;

  insert into public.inventory_movements (
    product_id, effective_on, quantity_delta, value_delta_lyd, source_type, source_ref, unit_cost_lyd
  ) values (
    new.id,
    coalesce(nullif(current_setting('app.inventory_effective_on', true), '')::date, current_date),
    v_delta,
    v_value_delta,
    coalesce(nullif(current_setting('app.inventory_source', true), ''), 'stock_adjustment'),
    nullif(current_setting('app.inventory_ref', true), ''),
    v_unit_cost_lyd
  );
  return new;
end;
$$;
create trigger products_track_inventory_movement
  after update of stock on public.products
  for each row when (old.stock is distinct from new.stock)
  execute function public.track_inventory_movement();

insert into public.inventory_movements (product_id, effective_on, quantity_delta, value_delta_lyd, source_type, source_ref, unit_cost_lyd)
select
  p.id,
  current_date,
  p.stock,
  p.stock::bigint * round(coalesce(pc.cost_usd, 0) * coalesce(ss.usd_to_lyd, 1))::bigint,
  'opening',
  'accounting-start',
  round(coalesce(pc.cost_usd, 0) * coalesce(ss.usd_to_lyd, 1))::bigint
from public.products p
left join public.product_costs pc on pc.product_id = p.id
cross join public.store_settings ss
where ss.id = 1 and p.stock > 0;

create or replace function public.receive_inventory_shipment(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_lyd bigint,
  p_customs_cost_lyd bigint,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt_id uuid;
  v_goods_total bigint;
  v_extra_total bigint;
  v_allocated bigint := 0;
  v_count integer;
  v_index integer := 0;
  v_item record;
  v_product record;
  v_rate numeric;
  v_line_goods bigint;
  v_line_extra bigint;
  v_landed bigint;
  v_old_unit_cost bigint;
  v_average_cost bigint;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضف منتجاً واحداً على الأقل إلى الشحنة';
  end if;
  if p_shipping_cost_lyd < 0 or p_customs_cost_lyd < 0 then raise exception 'تكاليف الشحن والجمارك لا تقل عن صفر'; end if;
  if not exists (select 1 from public.accounting_suppliers where id = p_supplier_id and is_active) then
    raise exception 'المورد غير موجود أو غير نشط';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where coalesce((e ->> 'product_id')::bigint, 0) <= 0
       or coalesce((e ->> 'quantity')::integer, 0) <= 0
       or coalesce((e ->> 'unit_cost_lyd')::bigint, -1) < 0
  ) then raise exception 'بيانات أحد المنتجات غير صحيحة'; end if;
  if (select count(*) from jsonb_array_elements(p_items)) <>
     (select count(distinct (e ->> 'product_id')::bigint) from jsonb_array_elements(p_items) e) then
    raise exception 'لا تكرر المنتج في الشحنة نفسها';
  end if;
  select count(*)::integer,
         coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_cost_lyd')::bigint), 0)::bigint
    into v_count, v_goods_total
  from jsonb_array_elements(p_items) e;
  v_extra_total := p_shipping_cost_lyd + p_customs_cost_lyd;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  insert into public.inventory_receipts (
    supplier_id, invoice_ref, received_on, goods_cost_lyd, shipping_cost_lyd, customs_cost_lyd,
    total_cost_lyd, notes, created_by
  ) values (
    p_supplier_id, nullif(trim(p_invoice_ref), ''), p_received_on, v_goods_total,
    p_shipping_cost_lyd, p_customs_cost_lyd, v_goods_total + v_extra_total,
    nullif(trim(p_notes), ''), auth.uid()
  ) returning id into v_receipt_id;

  perform set_config('app.inventory_source', 'purchase', true);
  perform set_config('app.inventory_ref', v_receipt_id::text, true);
  perform set_config('app.inventory_effective_on', p_received_on::text, true);
  for v_item in
    select (e ->> 'product_id')::bigint as product_id,
           (e ->> 'quantity')::integer as quantity,
           (e ->> 'unit_cost_lyd')::bigint as unit_cost_lyd,
           ordinality::integer as row_number
    from jsonb_array_elements(p_items) with ordinality as x(e, ordinality)
    order by ordinality
  loop
    select p.id, p.name, p.stock, pc.cost_usd
      into v_product
    from public.products p
    left join public.product_costs pc on pc.product_id = p.id
    where p.id = v_item.product_id
    for update of p;
    if not found then raise exception 'المنتج رقم % غير موجود', v_item.product_id; end if;

    v_line_goods := v_item.quantity::bigint * v_item.unit_cost_lyd;
    if v_item.row_number = v_count then
      v_line_extra := v_extra_total - v_allocated;
    elsif v_goods_total > 0 then
      v_line_extra := round(v_extra_total::numeric * v_line_goods / v_goods_total)::bigint;
      v_allocated := v_allocated + v_line_extra;
    else
      v_line_extra := round(v_extra_total::numeric * v_item.quantity / (select sum((e ->> 'quantity')::integer) from jsonb_array_elements(p_items) e))::bigint;
      v_allocated := v_allocated + v_line_extra;
    end if;
    v_landed := v_line_goods + v_line_extra;

    insert into public.inventory_receipt_items (receipt_id, product_id, product_name, quantity, unit_cost_lyd, landed_cost_lyd)
    values (v_receipt_id, v_product.id, v_product.name, v_item.quantity, v_item.unit_cost_lyd, v_landed);

    v_old_unit_cost := case
      when v_product.cost_usd is null then round(v_item.unit_cost_lyd / v_rate)::bigint
      else round(v_product.cost_usd * v_rate)::bigint
    end;
    v_average_cost := round(
      (v_product.stock::numeric * v_old_unit_cost + v_landed) / (v_product.stock + v_item.quantity)
    )::bigint;
    insert into public.product_costs (product_id, cost_usd, updated_at)
    values (v_product.id, round(v_average_cost / v_rate, 2), now())
    on conflict (product_id) do update set cost_usd = excluded.cost_usd, updated_at = now();

    perform set_config('app.inventory_value_delta_lyd', v_landed::text, true);
    update public.products set stock = stock + v_item.quantity where id = v_product.id;
  end loop;
  perform set_config('app.inventory_value_delta_lyd', '', true);
  return v_receipt_id;
end;
$$;

create or replace function public.record_supplier_payment(
  p_receipt_id uuid,
  p_amount_lyd bigint,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_paid bigint;
  v_id bigint;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount_lyd <= 0 then raise exception 'أدخل مبلغاً أكبر من صفر'; end if;
  select total_cost_lyd into v_total from public.inventory_receipts where id = p_receipt_id for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid from public.supplier_payments where receipt_id = p_receipt_id;
  if v_paid + p_amount_lyd > v_total then raise exception 'المبلغ يتجاوز المتبقي على المورد'; end if;
  insert into public.supplier_payments (receipt_id, amount_lyd, paid_on, payment_method, notes, created_by)
  values (p_receipt_id, p_amount_lyd, p_paid_on, p_payment_method, nullif(trim(p_notes), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_accounting_expense_payment(
  p_expense_id bigint,
  p_amount_lyd bigint,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_paid bigint;
  v_id bigint;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount_lyd <= 0 then raise exception 'أدخل مبلغاً أكبر من صفر'; end if;
  select amount_lyd into v_total from public.accounting_expenses where id = p_expense_id for update;
  if not found then raise exception 'المصروف غير موجود'; end if;
  select coalesce(sum(amount_lyd), 0) into v_paid from public.accounting_expense_payments where expense_id = p_expense_id;
  if v_paid + p_amount_lyd > v_total then raise exception 'المبلغ يتجاوز المتبقي من المصروف'; end if;
  insert into public.accounting_expense_payments (expense_id, amount_lyd, paid_on, payment_method, notes, created_by)
  values (p_expense_id, p_amount_lyd, p_paid_on, p_payment_method, nullif(trim(p_notes), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.generate_recurring_accounting_expenses(p_month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_inserted integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_month <> v_month then raise exception 'اختر أول يوم من الشهر'; end if;
  insert into public.accounting_expenses (
    expense_type, category, description, amount_lyd, incurred_on, template_id, period_month, created_by
  )
  select t.expense_type, t.category, t.title, t.amount_lyd,
         make_date(extract(year from v_month)::integer, extract(month from v_month)::integer,
                   least(t.day_of_month, extract(day from (v_month + interval '1 month - 1 day'))::integer)),
         t.id, v_month, auth.uid()
  from public.accounting_expense_templates t
  where t.is_active and t.starts_on <= v_month and (t.ends_on is null or t.ends_on >= v_month)
  on conflict (template_id, period_month) do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

create or replace function public.calculate_zakat_estimate(
  p_assessment_date date,
  p_haul_start_date date,
  p_nisab_lyd bigint,
  p_cash_lyd bigint,
  p_bank_lyd bigint,
  p_receivables_lyd bigint,
  p_other_liabilities_lyd bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inventory bigint;
  v_supplier_payables bigint;
  v_unpaid_expenses bigint;
  v_net bigint;
  v_haul boolean;
  v_due bigint;
  v_id bigint;
  v_first_tracking_date date;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_assessment_date > current_date then raise exception 'تاريخ التقييم لا يكون في المستقبل'; end if;
  if p_haul_start_date > p_assessment_date then raise exception 'بداية الحول بعد تاريخ التقييم'; end if;
  if p_nisab_lyd <= 0 or p_cash_lyd < 0 or p_bank_lyd < 0 or p_receivables_lyd < 0 or p_other_liabilities_lyd < 0 then
    raise exception 'أدخل النصاب والأرصدة بقيم صحيحة';
  end if;
  select min(effective_on) into v_first_tracking_date from public.inventory_movements;
  if v_first_tracking_date is not null and p_assessment_date < v_first_tracking_date then
    raise exception 'لا تتوفر حركة مخزون موثوقة قبل تاريخ بدء التسجيل';
  end if;

  select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint
    into v_inventory
  from public.inventory_movements where effective_on <= p_assessment_date;

  select coalesce(sum(r.total_cost_lyd - coalesce(p.paid, 0)), 0)::bigint
    into v_supplier_payables
  from public.inventory_receipts r
  left join (
    select receipt_id, sum(amount_lyd) filter (where paid_on <= p_assessment_date) as paid
    from public.supplier_payments group by receipt_id
  ) p on p.receipt_id = r.id
  where r.received_on <= p_assessment_date;

  select coalesce(sum(e.amount_lyd - coalesce(p.paid, 0)), 0)::bigint
    into v_unpaid_expenses
  from public.accounting_expenses e
  left join (
    select expense_id, sum(amount_lyd) filter (where paid_on <= p_assessment_date) as paid
    from public.accounting_expense_payments group by expense_id
  ) p on p.expense_id = e.id
  where e.incurred_on <= p_assessment_date;

  v_net := p_cash_lyd + p_bank_lyd + p_receivables_lyd + v_inventory
    - v_supplier_payables - v_unpaid_expenses - p_other_liabilities_lyd;
  v_haul := p_haul_start_date + 354 <= p_assessment_date;
  v_due := case when v_haul and v_net >= p_nisab_lyd then round(v_net * 0.025)::bigint else 0 end;

  insert into public.zakat_assessments (
    assessment_date, haul_start_date, nisab_lyd, cash_lyd, bank_lyd, receivables_lyd,
    inventory_value_lyd, supplier_payables_lyd, unpaid_expenses_lyd, other_liabilities_lyd,
    net_zakatable_lyd, haul_complete, zakat_due_lyd, created_by
  ) values (
    p_assessment_date, p_haul_start_date, p_nisab_lyd, p_cash_lyd, p_bank_lyd, p_receivables_lyd,
    v_inventory, v_supplier_payables, v_unpaid_expenses, p_other_liabilities_lyd,
    v_net, v_haul, v_due, auth.uid()
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id, 'assessment_date', p_assessment_date, 'inventory_value_lyd', v_inventory,
    'supplier_payables_lyd', v_supplier_payables, 'unpaid_expenses_lyd', v_unpaid_expenses,
    'net_zakatable_lyd', v_net, 'haul_complete', v_haul, 'zakat_due_lyd', v_due
  );
end;
$$;

create or replace function public.admin_accounting_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'فترة التقرير غير صحيحة'; end if;

  with sales as (
    select o.*, coalesce(oc.cost_total, 0) as cost_total
    from public.orders o
    left join public.order_costs oc on oc.order_id = o.id
    where o.created_at >= p_from::timestamptz and o.created_at < (p_to + 1)::timestamptz
      and o.status <> 'cancelled'
  ),
  paid_suppliers as (
    select coalesce(sum(amount_lyd), 0) as total
    from public.supplier_payments where paid_on between p_from and p_to
  ),
  paid_expenses as (
    select coalesce(sum(amount_lyd), 0) as total
    from public.accounting_expense_payments where paid_on between p_from and p_to
  ),
  inventory as (
    select greatest(coalesce(sum(value_delta_lyd), 0), 0)::bigint as total
    from public.inventory_movements where effective_on <= p_to
  ),
  supplier_due as (
    select coalesce(sum(r.total_cost_lyd - coalesce(p.paid, 0)), 0)::bigint as total
    from public.inventory_receipts r
    left join (
      select receipt_id, sum(amount_lyd) as paid from public.supplier_payments where paid_on <= p_to group by receipt_id
    ) p on p.receipt_id = r.id
    where r.received_on <= p_to
  ),
  expense_due as (
    select coalesce(sum(e.amount_lyd - coalesce(p.paid, 0)), 0)::bigint as total
    from public.accounting_expenses e
    left join (
      select expense_id, sum(amount_lyd) as paid from public.accounting_expense_payments where paid_on <= p_to group by expense_id
    ) p on p.expense_id = e.id
    where e.incurred_on <= p_to
  )
  select jsonb_build_object(
    'sales', (select coalesce(sum(subtotal - product_discount - coupon_discount), 0) from sales),
    'cost_of_goods', (select coalesce(sum(cost_total), 0) from sales),
    'gross_profit', (select coalesce(sum(subtotal - product_discount - coupon_discount - cost_total), 0) from sales),
    'orders', (select count(*) from sales),
    'purchases', (select coalesce(sum(total_cost_lyd), 0) from public.inventory_receipts where received_on between p_from and p_to),
    'expenses', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where incurred_on between p_from and p_to),
    'salaries', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where expense_type = 'salary' and incurred_on between p_from and p_to),
    'operating_expenses', (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where expense_type = 'operating' and incurred_on between p_from and p_to),
    'net_profit', (select coalesce(sum(subtotal - product_discount - coupon_discount - cost_total), 0) from sales)
      - (select coalesce(sum(amount_lyd), 0) from public.accounting_expenses where incurred_on between p_from and p_to),
    'supplier_payments', (select total from paid_suppliers),
    'expense_payments', (select total from paid_expenses),
    'estimated_sales_collected', (select coalesce(sum(total), 0) from public.orders where status = 'delivered' and updated_at::date between p_from and p_to),
    'estimated_cash_out', (select total from paid_suppliers) + (select total from paid_expenses),
    'estimated_net_cash_flow', (select coalesce(sum(total), 0) from public.orders where status = 'delivered' and updated_at::date between p_from and p_to)
      - (select total from paid_suppliers) - (select total from paid_expenses),
    'inventory_value_current', (select total from inventory),
    'supplier_payables_current', (select total from supplier_due),
    'unpaid_expenses_current', (select total from expense_due)
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.receive_inventory_shipment(bigint, text, date, bigint, bigint, text, jsonb) from public, anon;
revoke execute on function public.record_supplier_payment(uuid, bigint, date, public.payment_method, text) from public, anon;
revoke execute on function public.record_accounting_expense_payment(bigint, bigint, date, public.payment_method, text) from public, anon;
revoke execute on function public.generate_recurring_accounting_expenses(date) from public, anon;
revoke execute on function public.calculate_zakat_estimate(date, date, bigint, bigint, bigint, bigint, bigint) from public, anon;
revoke execute on function public.admin_accounting_report(date, date) from public, anon;
grant execute on function public.receive_inventory_shipment(bigint, text, date, bigint, bigint, text, jsonb) to authenticated;
grant execute on function public.record_supplier_payment(uuid, bigint, date, public.payment_method, text) to authenticated;
grant execute on function public.record_accounting_expense_payment(bigint, bigint, date, public.payment_method, text) to authenticated;
grant execute on function public.generate_recurring_accounting_expenses(date) to authenticated;
grant execute on function public.calculate_zakat_estimate(date, date, bigint, bigint, bigint, bigint, bigint) to authenticated;
grant execute on function public.admin_accounting_report(date, date) to authenticated;
