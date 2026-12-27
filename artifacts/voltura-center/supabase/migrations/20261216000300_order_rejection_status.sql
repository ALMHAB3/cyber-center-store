alter type public.order_status add value if not exists 'rejected';

alter table public.orders
  add column rejection_reason text
  check (rejection_reason is null or char_length(rejection_reason) <= 300);

comment on column public.orders.rejection_reason is
  'سبب رفض الطلب، ويُحفظ عند انتقال الطلب من الانتظار إلى الرفض.';

notify pgrst, 'reload schema';
