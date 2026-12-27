begin;

alter table public.accounting_audit_log
  add column if not exists actor_name text,
  add column if not exists summary text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.accounting_audit_log
  drop constraint if exists accounting_audit_log_action_check;
alter table public.accounting_audit_log
  add constraint accounting_audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'CSV_DOWNLOAD', 'ADMIN_ACTION'));

create index if not exists accounting_audit_log_created_idx
  on public.accounting_audit_log (created_at desc, id desc);
create index if not exists accounting_audit_log_actor_idx
  on public.accounting_audit_log (actor_id, created_at desc);

revoke insert, update, delete on public.accounting_audit_log from public, anon, authenticated;
grant select, insert on public.accounting_audit_log to service_role;
grant usage, select on sequence public.accounting_audit_log_id_seq to service_role;

create or replace function public.sanitize_admin_audit_row(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_row, '{}'::jsonb) - array[
    'phone',
    'phone_number',
    'mobile',
    'customer_phone',
    'customer_name',
    'customer_city',
    'recipient_name',
    'recipient_phone',
    'address',
    'shipping_address',
    'city_name',
    'email',
    'contact_email',
    'user_id',
    'notes',
    'serial_number',
    'idempotency_key',
    'password',
    'password_hash',
    'access_token',
    'refresh_token',
    'session_token',
    'api_key',
    'secret'
  ]::text[];
$$;

create or replace function public.capture_admin_audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_actor_name text;
  v_old_full jsonb;
  v_new_full jsonb;
  v_old jsonb;
  v_new jsonb;
  v_current jsonb;
  v_entity_id text;
begin
  v_actor_id := public.current_admin_actor_id();
  if v_actor_id is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_actor_id and p.role = 'admin'
  ) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.username), ''), 'مدير')
    into v_actor_name
  from public.profiles p
  where p.id = v_actor_id;

  if tg_op <> 'INSERT' then
    v_old_full := to_jsonb(old);
    v_old := public.sanitize_admin_audit_row(v_old_full);
  end if;
  if tg_op <> 'DELETE' then
    v_new_full := to_jsonb(new);
    v_new := public.sanitize_admin_audit_row(v_new_full);
  end if;
  v_current := coalesce(v_new, v_old, '{}'::jsonb);
  v_entity_id := coalesce(
    v_current ->> 'id',
    v_current ->> 'order_id',
    v_current ->> 'product_id',
    v_current ->> 'receipt_id',
    v_current ->> 'sale_id',
    v_current ->> 'expense_id',
    v_current ->> 'template_id',
    v_current ->> 'serial_id',
    v_current ->> 'year',
    'unknown'
  );

  if tg_op = 'UPDATE' and v_old_full = v_new_full then
    return new;
  end if;

  insert into public.accounting_audit_log (
    actor_id, actor_name, action, entity_type, entity_id, summary, old_data, new_data
  ) values (
    v_actor_id,
    coalesce(v_actor_name, 'مدير'),
    tg_op,
    tg_table_name,
    v_entity_id,
    format('%s %s', tg_op, tg_table_name),
    v_old,
    v_new
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create or replace function public.prevent_admin_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'سجل التدقيق غير قابل للتعديل أو الحذف';
end;
$$;

create trigger accounting_audit_log_immutable
  before update or delete on public.accounting_audit_log
  for each row execute function public.prevent_admin_audit_mutation();

drop trigger if exists accounting_suppliers_audit on public.accounting_suppliers;
drop trigger if exists inventory_receipts_audit on public.inventory_receipts;
drop trigger if exists inventory_receipt_items_audit on public.inventory_receipt_items;
drop trigger if exists supplier_payments_audit on public.supplier_payments;
drop trigger if exists accounting_expense_templates_audit on public.accounting_expense_templates;
drop trigger if exists accounting_expenses_audit on public.accounting_expenses;
drop trigger if exists accounting_expense_payments_audit on public.accounting_expense_payments;
drop trigger if exists accounting_opening_balances_audit on public.accounting_opening_balances;
drop trigger if exists inventory_movements_audit on public.inventory_movements;
drop trigger if exists zakat_assessments_audit on public.zakat_assessments;
drop trigger if exists accounting_external_income_audit on public.accounting_external_income;

do $$
declare
  v_table text;
  v_tables text[] := array[
    'profiles',
    'products',
    'product_costs',
    'product_images',
    'product_variants',
    'categories',
    'brands',
    'banners',
    'coupons',
    'cities',
    'store_settings',
    'annual_goals',
    'orders',
    'order_items',
    'order_costs',
    'order_item_costs',
    'warranty_serials',
    'warranty_invoices',
    'warranty_invoice_items',
    'inventory_movements',
    'accounting_suppliers',
    'inventory_receipts',
    'inventory_receipt_items',
    'inventory_receipt_attachments',
    'supplier_payments',
    'accounting_expenses',
    'accounting_expense_templates',
    'accounting_expense_payments',
    'accounting_opening_balances',
    'zakat_assessments',
    'accounting_external_income',
    'treasury_accounts',
    'treasury_transactions',
    'manual_sales',
    'manual_sale_items'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('drop trigger if exists admin_audit_row on public.%I', v_table);
      execute format(
        'create trigger admin_audit_row after insert or update or delete on public.%I for each row execute function public.capture_admin_audit_row()',
        v_table
      );
    end if;
  end loop;
end;
$$;

revoke all on function public.sanitize_admin_audit_row(jsonb) from public, anon, authenticated;
revoke all on function public.capture_admin_audit_row() from public, anon, authenticated;
revoke all on function public.prevent_admin_audit_mutation() from public, anon, authenticated;
grant execute on function public.capture_admin_audit_row() to service_role;
grant execute on function public.prevent_admin_audit_mutation() to service_role;

commit;
