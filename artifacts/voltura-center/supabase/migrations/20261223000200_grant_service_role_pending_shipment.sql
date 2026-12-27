begin;

-- Admin server actions call this RPC with the service-role client only after
-- validating the current admin and shipment-create permission.
grant execute on function public.create_pending_inventory_shipment_with_invoice_currency(
  bigint, text, date, numeric, numeric, text, jsonb, uuid, text, numeric, numeric
) to service_role;

notify pgrst, 'reload schema';
commit;
