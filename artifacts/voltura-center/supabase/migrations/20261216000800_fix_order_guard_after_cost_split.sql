create or replace function public.guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.total, new.subtotal, new.product_discount, new.coupon_discount, new.delivery_fee, new.user_id, new.order_number)
     is distinct from
     (old.total, old.subtotal, old.product_discount, old.coupon_discount, old.delivery_fee, old.user_id, old.order_number) then
    raise exception 'لا يمكن تعديل مبالغ الطلب بعد إنشائه';
  end if;

  if old.status in (
    'rejected'::public.order_status,
    'cancelled'::public.order_status,
    'delivered'::public.order_status,
    'not_delivered'::public.order_status
  ) and new.status is distinct from old.status then
    raise exception 'حالة الطلب نهائية ولا يمكن تغييرها';
  end if;

  if new.status is distinct from old.status then
    if old.status = 'pending'::public.order_status
       and new.status not in (
         'confirmed'::public.order_status,
         'rejected'::public.order_status
       ) then
      raise exception 'اقبل الطلب أو ارفضه أولاً';
    elsif old.status = 'confirmed'::public.order_status
       and new.status <> 'processing'::public.order_status then
      raise exception 'علّم الطلب بأنه تم تجهيزه أولاً';
    elsif old.status = 'processing'::public.order_status
       and new.status <> 'shipped'::public.order_status then
      raise exception 'حدّث الطلب إلى جاري التوصيل أولاً';
    elsif old.status = 'shipped'::public.order_status
       and new.status not in (
         'delivered'::public.order_status,
         'not_delivered'::public.order_status
       ) then
      raise exception 'اختر تم التسليم أو لم يتم التسليم';
    end if;
  end if;

  if new.status = 'rejected'::public.order_status
     and old.status is distinct from new.status then
    if old.status is distinct from 'pending'::public.order_status then
      raise exception 'يمكن رفض الطلب قبل تأكيده فقط';
    end if;
    if char_length(trim(coalesce(new.rejection_reason, ''))) = 0 then
      raise exception 'أدخل سبب رفض الطلب';
    end if;
  elsif new.status <> 'rejected'::public.order_status then
    new.rejection_reason := null;
  end if;

  if old.status = 'rejected'::public.order_status
     and new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'لا يمكن تغيير سبب رفض طلب نهائي';
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';
