begin;

alter function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  rename to edit_inventory_receipt_unlocked;

revoke all on function public.edit_inventory_receipt_unlocked(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, authenticated, service_role;

create function public.edit_inventory_receipt(
  p_receipt_id uuid,
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_created_at timestamptz;
  v_paid_before_system bigint;
begin
  if not public.is_owner() then
    raise exception 'غير مصرح بتعديل فواتير الشحن';
  end if;

  select r.created_at, coalesce(r.paid_before_system_lyd, 0)
  into v_created_at, v_paid_before_system
  from public.inventory_receipts r
  where r.id = p_receipt_id
  for update;

  if not found then
    raise exception 'فاتورة الشحن غير موجودة';
  end if;

  if v_paid_before_system > 0
     or exists (
       select 1
       from public.supplier_payments p
       where p.receipt_id = p_receipt_id
     ) then
    raise exception 'لا يمكن تعديل الفاتورة بعد تسجيل أول دفعة للمورد';
  end if;

  if v_created_at <= pg_catalog.clock_timestamp() - interval '5 days' then
    raise exception 'انتهت مهلة التعديل؛ لا يمكن تعديل الفاتورة بعد مرور خمسة أيام من إضافتها';
  end if;

  perform public.edit_inventory_receipt_unlocked(
    p_receipt_id,
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    p_items
  );
end;
$$;

revoke all on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, service_role;
grant execute on function public.edit_inventory_receipt(uuid, bigint, text, date, numeric, numeric, text, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;
