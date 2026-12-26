-- Cyber Center order numbers start with CC- (CC-1001, CC-1002…).
alter table public.orders
  alter column order_number set default ('CC-' || nextval('public.order_number_seq'));
