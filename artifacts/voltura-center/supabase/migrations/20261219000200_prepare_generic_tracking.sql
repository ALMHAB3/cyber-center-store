-- Keep shipment tracking independent of any delivery company.
-- Copy existing values before the app switches to the generic column.
alter table public.orders
  add column tracking_number text;

update public.orders
set tracking_number = vanex_tracking
where tracking_number is null
  and vanex_tracking is not null;
