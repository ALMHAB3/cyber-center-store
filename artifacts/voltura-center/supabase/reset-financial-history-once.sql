do $$
declare
  v_opening_balance_rows bigint;
  v_income_rows bigint;
  v_expense_payment_rows bigint;
  v_expense_rows bigint;
begin
  select count(*) into v_opening_balance_rows from public.accounting_opening_balances;
  select count(*) into v_income_rows from public.accounting_external_income;
  select count(*) into v_expense_payment_rows from public.accounting_expense_payments;
  select count(*) into v_expense_rows from public.accounting_expenses;

  if v_opening_balance_rows <> 0
     or v_income_rows <> 4
     or v_expense_payment_rows <> 2
     or v_expense_rows <> 2 then
    raise exception 'Financial data changed after the approved count; no rows were deleted.';
  end if;

  delete from public.accounting_expense_payments;
  delete from public.accounting_expenses;
  delete from public.accounting_external_income;
  delete from public.accounting_opening_balances;

  if (select count(*) from public.supplier_payments) <> 0
     or (select count(*) from public.inventory_receipts) <> 1
     or (select count(*) from public.inventory_movements) <> 21
     or (select count(*) from public.orders) <> 0 then
    raise exception 'A protected record count changed; the transaction has been rolled back.';
  end if;
end;
$$;
