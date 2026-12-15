alter table public.supplier_payments
  add column bank_name text,
  add constraint supplier_payments_bank_name_check
    check (bank_name is null or bank_name in ('مصرف شمال أفريقيا', 'مصرف التجاري الوطني'));

create or replace function public.record_supplier_payment_currency(
  p_receipt_id uuid,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_payment_method public.payment_method,
  p_bank_name text default null,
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
  v_paid_before_system bigint;
  v_paid bigint;
  v_due bigint;
  v_amount_lyd bigint;
  v_amount_usd numeric(20, 2);
  v_rate numeric(10, 4);
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000 then
    raise exception 'أدخل مبلغاً صحيحاً أكبر من صفر';
  end if;
  if p_currency is null or p_currency not in ('USD', 'LYD') then raise exception 'اختر الدولار أو الدينار'; end if;
  if p_currency = 'USD' and round(p_amount, 2) <> p_amount then
    raise exception 'أدخل الدولار بدقة سنتين كحد أقصى بعد الفاصلة';
  end if;
  if p_currency = 'LYD' and round(p_amount) <> p_amount then
    raise exception 'أدخل الدينار كعدد صحيح';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'bank_transfer') then
    raise exception 'طريقة الدفع غير متاحة في الخزينة';
  end if;
  if p_payment_method = 'bank_transfer' then
    if p_bank_name not in ('مصرف شمال أفريقيا', 'مصرف التجاري الوطني') then
      raise exception 'اختر مصرف شمال أفريقيا أو مصرف التجاري الوطني';
    end if;
  elsif nullif(trim(coalesce(p_bank_name, '')), '') is not null then
    raise exception 'لا تختَر مصرفاً عند الدفع النقدي';
  end if;
  if p_paid_on is null or char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'تاريخ الدفع أو الملاحظات غير صحيحة';
  end if;

  select total_cost_lyd, paid_before_system_lyd
    into v_total, v_paid_before_system
  from public.inventory_receipts
  where id = p_receipt_id
  for update;
  if not found then raise exception 'الشحنة غير موجودة'; end if;

  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select coalesce(sum(amount_lyd), 0) into v_paid
  from public.supplier_payments
  where receipt_id = p_receipt_id;
  v_due := v_total - v_paid_before_system - v_paid;
  if v_due <= 0 then raise exception 'الشحنة مسددة بالكامل'; end if;

  if p_currency = 'USD' then
    v_amount_usd := p_amount::numeric(20, 2);
    v_amount_lyd := round(p_amount * v_rate)::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدولار يتجاوز الرصيد المتبقي بعد التحويل'; end if;
  else
    v_amount_usd := null;
    v_amount_lyd := p_amount::bigint;
    if v_amount_lyd > v_due then raise exception 'المبلغ بالدينار يتجاوز الرصيد المتبقي'; end if;
  end if;
  if v_amount_lyd <= 0 then raise exception 'المبلغ أصغر من الحد الذي يمكن تسجيله بالدينار'; end if;

  insert into public.supplier_payments (
    receipt_id, amount_lyd, amount_usd, exchange_rate, paid_on,
    payment_method, bank_name, notes, created_by
  ) values (
    p_receipt_id, v_amount_lyd, v_amount_usd, v_rate, p_paid_on,
    p_payment_method, nullif(trim(p_bank_name), ''), nullif(trim(p_notes), ''), auth.uid()
  );

  return v_amount_lyd;
end;
$$;

revoke execute on function public.record_supplier_payment_currency(uuid, numeric, text, date, public.payment_method, text, text) from public, anon;
grant execute on function public.record_supplier_payment_currency(uuid, numeric, text, date, public.payment_method, text, text) to authenticated;

notify pgrst, 'reload schema';
