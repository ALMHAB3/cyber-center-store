alter table public.supplier_payments
  add column amount_usd numeric(20, 2) check (amount_usd is null or amount_usd > 0),
  add column exchange_rate numeric(10, 4) check (exchange_rate is null or exchange_rate > 0);

create or replace function public.record_supplier_payment_usd(
  p_receipt_id uuid,
  p_amount_usd numeric,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_notes text default null
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_paid bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_rate numeric;
  v_max_usd numeric(20, 2);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount_usd is null or p_amount_usd <= 0 or round(p_amount_usd, 2) <> p_amount_usd then
    raise exception 'أدخل مبلغاً بالدولار بدقة سنتين كحد أقصى';
  end if;
  if p_amount_usd > 1000000000000 or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'مبلغ الدفعة أو الملاحظات أكبر من الحد المسموح';
  end if;

  select total_cost_lyd into v_total
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select coalesce(sum(amount_lyd), 0) into v_paid
  from public.supplier_payments
  where receipt_id = p_receipt_id;
  v_due := v_total - v_paid;
  if v_due <= 0 then raise exception 'الشحنة مسددة بالكامل'; end if;
  v_max_usd := greatest(round(v_due::numeric / v_rate, 2), 0.01);
  if p_amount_usd > v_max_usd then
    raise exception 'مبلغ الدفعة بالدولار يتجاوز الرصيد المتبقي';
  end if;

  if p_amount_usd = v_max_usd then
    v_amount_lyd := v_due;
  else
    v_amount_lyd := least(round(p_amount_usd * v_rate)::bigint, v_due);
  end if;
  if v_amount_lyd <= 0 then raise exception 'مبلغ الدفعة أصغر من الحد الذي يمكن تسجيله بالدينار'; end if;

  insert into public.supplier_payments (
    receipt_id, amount_lyd, amount_usd, exchange_rate, paid_on, payment_method, notes, created_by
  ) values (
    p_receipt_id, v_amount_lyd, p_amount_usd, v_rate, p_paid_on, p_payment_method,
    nullif(trim(p_notes), ''), auth.uid()
  );
  return v_amount_lyd;
end;
$$;

revoke execute on function public.record_supplier_payment_usd(uuid, numeric, date, public.payment_method, text) from public, anon;
grant execute on function public.record_supplier_payment_usd(uuid, numeric, date, public.payment_method, text) to authenticated;

notify pgrst, 'reload schema';
