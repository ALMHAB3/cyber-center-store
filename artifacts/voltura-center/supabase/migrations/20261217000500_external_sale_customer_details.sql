alter table public.manual_sales
  add column customer_name text,
  add column customer_phone text,
  add column customer_city text;

alter table public.manual_sales
  add constraint manual_sales_customer_name_check
    check (customer_name is null or char_length(btrim(customer_name)) between 3 and 80),
  add constraint manual_sales_customer_phone_check
    check (customer_phone is null or customer_phone ~ '^09[1-6][0-9]{7}$'),
  add constraint manual_sales_customer_city_check
    check (customer_city is null or char_length(btrim(customer_city)) between 2 and 80);

create or replace function public.validate_manual_sale_item_variant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.variant_id is null and exists (
    select 1
    from public.product_variants variant
    where variant.product_id = new.product_id
      and variant.is_active
  ) then
    raise exception 'اختر لون المنتج قبل تسجيل البيع';
  end if;
  return new;
end;
$$;

drop trigger if exists manual_sale_items_require_variant on public.manual_sale_items;
create trigger manual_sale_items_require_variant
before insert or update of product_id, variant_id
on public.manual_sale_items
for each row execute function public.validate_manual_sale_item_variant();

revoke execute on function public.record_external_sale(uuid, text, text, date, text, text, jsonb)
  from public, anon, authenticated;

create or replace function public.record_external_sale_with_customer(
  p_customer_name text,
  p_customer_phone text,
  p_customer_city text,
  p_idempotency_key uuid,
  p_source text,
  p_source_name text,
  p_sale_date date,
  p_currency text,
  p_account_id text,
  p_items jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_sale_id uuid;
  v_existing public.manual_sales;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_customer_name is null or char_length(btrim(p_customer_name)) not between 3 and 80 then
    raise exception 'أدخل اسم الزبون';
  end if;
  if p_customer_phone is null or p_customer_phone !~ '^09[1-6][0-9]{7}$' then
    raise exception 'أدخل رقم هاتف ليبي صحيح';
  end if;
  if p_customer_city is null or char_length(btrim(p_customer_city)) not between 2 and 80 then
    raise exception 'أدخل مدينة الزبون';
  end if;

  v_result := public.record_external_sale(
    p_idempotency_key,
    p_source,
    p_source_name,
    p_sale_date,
    p_currency,
    p_account_id,
    p_items
  );
  v_sale_id := (v_result ->> 'id')::uuid;

  update public.manual_sales
  set customer_name = btrim(p_customer_name),
      customer_phone = p_customer_phone,
      customer_city = btrim(p_customer_city)
  where id = v_sale_id
    and customer_name is null;

  if not found then
    select * into v_existing
    from public.manual_sales
    where id = v_sale_id;
    if v_existing.customer_name is distinct from btrim(p_customer_name)
       or v_existing.customer_phone is distinct from p_customer_phone
       or v_existing.customer_city is distinct from btrim(p_customer_city) then
      raise exception 'مفتاح العملية مرتبط ببيانات زبون مختلفة';
    end if;
  end if;

  return v_result;
end;
$$;

revoke execute on function public.record_external_sale_with_customer(
  text, text, text, uuid, text, text, date, text, text, jsonb
) from public, anon;
grant execute on function public.record_external_sale_with_customer(
  text, text, text, uuid, text, text, date, text, text, jsonb
) to authenticated;
