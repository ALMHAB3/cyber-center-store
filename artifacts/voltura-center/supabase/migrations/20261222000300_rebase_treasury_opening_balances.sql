begin;

create or replace function public.admin_treasury_account_balances()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate numeric(10, 4);
  v_result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select usd_to_lyd into v_rate from public.store_settings where id = 1;
  if coalesce(v_rate, 0) <= 0 then raise exception 'سعر الصرف غير مضبوط'; end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', balances.id,
      'name', balances.name,
      'currency', balances.currency,
      'opening_balance', balances.opening_balance,
      'opening_on', balances.opening_on,
      'income', balances.income,
      'outgoing', balances.outgoing,
      'balance', balances.opening_balance + balances.income - balances.outgoing,
      'balance_lyd', case
        when balances.currency = 'LYD'
          then round(balances.opening_balance + balances.income - balances.outgoing)::bigint
        else round((balances.opening_balance + balances.income - balances.outgoing) * v_rate)::bigint
      end,
      'has_transactions', balances.has_transactions,
      'latest_movement_on', balances.latest_movement_on
    ) order by balances.id
  ), '[]'::jsonb)
  into v_result
  from (
    select
      account.id,
      account.name,
      account.currency,
      account.opening_balance,
      account.opening_on,
      coalesce(sum(transaction.amount_original) filter (
        where transaction.direction = 'in'
          and transaction.effective_on >= account.opening_on
      ), 0)::numeric(20, 2) as income,
      coalesce(sum(transaction.amount_original) filter (
        where transaction.direction = 'out'
          and transaction.effective_on >= account.opening_on
      ), 0)::numeric(20, 2) as outgoing,
      count(transaction.id) > 0 as has_transactions,
      max(transaction.effective_on) as latest_movement_on
    from public.treasury_accounts account
    left join public.treasury_transactions transaction on transaction.account_id = account.id
    group by account.id
  ) balances;
  return v_result;
end;
$$;

create or replace function public.set_treasury_opening_balances(
  p_balances jsonb,
  p_opening_on date
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_account public.treasury_accounts;
  v_amount numeric(20, 2);
  v_actor_id uuid := public.current_admin_actor_id();
  v_latest_movement_on date;
  v_has_history boolean;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_opening_on is null or p_balances is null or jsonb_typeof(p_balances) <> 'array'
     or jsonb_array_length(p_balances) <> 5 then
    raise exception 'أدخل رصيداً افتتاحياً لكل حساب والتاريخ';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_balances) item(value)
    where coalesce(item.value ->> 'id', '') not in (
      'north_africa_bank', 'national_commercial_bank', 'cash_lyd', 'cash_usd', 'foreign_currency_usd'
    )
       or coalesce(item.value ->> 'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
  ) or (
    select count(distinct item.value ->> 'id')
    from jsonb_array_elements(p_balances) item(value)
  ) <> 5 then
    raise exception 'تحقق من مبالغ الحسابات';
  end if;

  select max(effective_on)
  into v_latest_movement_on
  from public.treasury_transactions;
  v_has_history := v_latest_movement_on is not null;

  if v_has_history then
    if not exists (
      select 1 from public.profiles profile
      where profile.id = v_actor_id
        and profile.role = 'admin'
        and profile.is_owner
    ) then
      raise exception 'إعادة ضبط الأرصدة الافتتاحية متاحة للمالك فقط';
    end if;
    if p_opening_on <= v_latest_movement_on then
      raise exception 'يجب أن يكون تاريخ بداية الأرصدة بعد آخر حركة مسجلة: %', v_latest_movement_on;
    end if;
  end if;

  for v_item in
    select item.value
    from jsonb_array_elements(p_balances) item(value)
    order by item.value ->> 'id'
  loop
    v_amount := (v_item ->> 'amount')::numeric(20, 2);
    select * into v_account
    from public.treasury_accounts
    where id = (v_item ->> 'id')
    for update;
    if not found then raise exception 'حساب الخزينة غير موجود'; end if;
    if v_amount > 1000000000000
       or (v_account.currency = 'LYD' and v_amount <> trunc(v_amount)) then
      raise exception 'تحقق من مبلغ الحساب %', v_account.name;
    end if;

    -- Keep the reset and re-entry atomic while recording both steps in the existing audit trigger.
    if v_has_history then
      update public.treasury_accounts
      set opening_balance = 0, opening_on = p_opening_on, updated_at = now()
      where id = v_account.id;
    end if;
    update public.treasury_accounts
    set opening_balance = v_amount, opening_on = p_opening_on, updated_at = now()
    where id = v_account.id;
  end loop;
end;
$$;

revoke all on function public.admin_treasury_account_balances() from public, anon;
grant execute on function public.admin_treasury_account_balances() to authenticated, service_role;
revoke all on function public.set_treasury_opening_balances(jsonb, date) from public, anon;
grant execute on function public.set_treasury_opening_balances(jsonb, date) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
