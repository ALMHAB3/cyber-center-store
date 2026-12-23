begin;

-- The admin server action validates the user's shipments/edit permission
-- before calling this RPC with the service-role client.
grant execute on function public.record_supplier_payment_for_account(
  uuid, numeric, text, date, text, text, text
) to service_role;

notify pgrst, 'reload schema';
commit;
