begin;

create sequence public.warranty_invoice_number_seq start with 1001;
revoke all on sequence public.warranty_invoice_number_seq from public, anon, authenticated, service_role;

create table public.warranty_serials (
  id bigint generated always as identity primary key,
  serial_number text not null check (char_length(btrim(serial_number)) between 1 and 120),
  product_id bigint not null references public.products (id) on delete restrict,
  variant_id bigint references public.product_variants (id) on delete restrict,
  status text not null default 'available' check (status in ('available', 'reserved', 'sold')),
  order_item_id bigint references public.order_items (id) on delete restrict,
  manual_sale_item_id bigint references public.manual_sale_items (id) on delete restrict,
  warranty_months integer not null default 0 check (warranty_months >= 0),
  warranty_expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint warranty_serial_assignment_check check (
    (status = 'available' and order_item_id is null and manual_sale_item_id is null)
    or (status = 'reserved' and order_item_id is not null and manual_sale_item_id is null)
    or (status = 'sold' and num_nonnulls(order_item_id, manual_sale_item_id) = 1)
  )
);

create unique index warranty_serials_normalized_unique
  on public.warranty_serials (upper(btrim(serial_number)));
create index warranty_serials_order_item_idx
  on public.warranty_serials (order_item_id)
  where order_item_id is not null;
create index warranty_serials_manual_item_idx
  on public.warranty_serials (manual_sale_item_id)
  where manual_sale_item_id is not null;
create trigger warranty_serials_updated_at
  before update on public.warranty_serials
  for each row execute function public.set_updated_at();

create table public.warranty_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique default ('W-' || lpad(nextval('public.warranty_invoice_number_seq')::text, 8, '0')),
  order_id uuid unique references public.orders (id) on delete restrict,
  manual_sale_id uuid unique references public.manual_sales (id) on delete restrict,
  customer_name text not null,
  customer_phone text not null,
  customer_city text not null,
  sale_date date not null,
  currency text not null check (currency in ('LYD', 'USD')),
  created_at timestamptz not null default now(),
  constraint warranty_invoice_source_check check (num_nonnulls(order_id, manual_sale_id) = 1)
);
create index warranty_invoices_sale_date_idx
  on public.warranty_invoices (sale_date desc, created_at desc);

create table public.warranty_invoice_items (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references public.warranty_invoices (id) on delete cascade,
  serial_id bigint not null references public.warranty_serials (id) on delete restrict,
  product_id bigint references public.products (id) on delete set null,
  variant_id bigint references public.product_variants (id) on delete set null,
  product_name text not null,
  variant_name text,
  sku text,
  serial_number text not null,
  warranty_months integer not null check (warranty_months >= 0),
  warranty_expires_on date,
  unique (invoice_id, serial_id),
  unique (serial_id),
  unique (serial_number)
);
create index warranty_invoice_items_invoice_idx on public.warranty_invoice_items (invoice_id, id);
create index warranty_invoice_items_serial_search_idx on public.warranty_invoice_items (upper(btrim(serial_number)));

alter table public.warranty_serials enable row level security;
alter table public.warranty_invoices enable row level security;
alter table public.warranty_invoice_items enable row level security;

create policy "warranty_serials: admin read"
  on public.warranty_serials for select to authenticated
  using (public.is_admin());
create policy "warranty_invoices: admin read"
  on public.warranty_invoices for select to authenticated
  using (public.is_admin());
create policy "warranty_invoice_items: admin read"
  on public.warranty_invoice_items for select to authenticated
  using (public.is_admin());

revoke all on public.warranty_serials, public.warranty_invoices, public.warranty_invoice_items
  from anon, authenticated;
grant select on public.warranty_serials, public.warranty_invoices, public.warranty_invoice_items to authenticated;

create function public.assign_order_warranty_serials(p_order_id uuid, p_assignments jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item public.order_items%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_assignment jsonb;
  v_serial_text text;
  v_serial public.warranty_serials%rowtype;
  v_serial_numbers jsonb;
  v_product_id bigint;
  v_variant_id bigint;
  v_warranty_months integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_order_id is null or p_assignments is null or jsonb_typeof(p_assignments) <> 'array' then
    raise exception 'بيانات الأرقام التسلسلية غير صحيحة';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if v_order.status not in ('confirmed'::public.order_status, 'processing'::public.order_status, 'shipped'::public.order_status) then
    raise exception 'لا يمكن تسجيل الأرقام التسلسلية في هذه المرحلة';
  end if;

  if jsonb_array_length(p_assignments) = 0
     or exists (
       select 1 from jsonb_array_elements(p_assignments) assignment(value)
       where coalesce(assignment.value ->> 'itemId', '') !~ '^[1-9][0-9]*$'
          or coalesce(jsonb_typeof(assignment.value -> 'serialNumbers'), 'null') <> 'array'
     ) then
    raise exception 'أدخل رقماً تسلسلياً صحيحاً لكل قطعة';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_assignments) assignment(value)
    cross join lateral jsonb_array_elements(assignment.value -> 'serialNumbers') serial(value)
    where jsonb_typeof(serial.value) <> 'string'
       or char_length(btrim(serial.value #>> '{}')) not between 1 and 120
  ) then
    raise exception 'أدخل رقماً تسلسلياً صحيحاً لكل قطعة';
  end if;

  if (select count(*) from jsonb_array_elements(p_assignments))
       <> (select count(*) from public.order_items where order_id = p_order_id)
     or exists (
       select 1
       from jsonb_array_elements(p_assignments) assignment(value)
       group by (assignment.value ->> 'itemId')::bigint
       having count(*) > 1
     )
     or exists (
       select 1
       from public.order_items item
       where item.order_id = p_order_id
         and not exists (
           select 1 from jsonb_array_elements(p_assignments) assignment(value)
           where (assignment.value ->> 'itemId')::bigint = item.id
         )
     ) then
    raise exception 'تأكد من إدخال الأرقام لكل صنف في الطلب';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_assignments) assignment(value)
    join public.order_items item
      on item.id = (assignment.value ->> 'itemId')::bigint
     and item.order_id = p_order_id
    where jsonb_array_length(assignment.value -> 'serialNumbers') <> item.quantity
  ) then
    raise exception 'عدد الأرقام التسلسلية يجب أن يساوي كمية كل صنف';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_assignments) assignment(value)
    cross join lateral jsonb_array_elements_text(assignment.value -> 'serialNumbers') serial(value)
    group by upper(btrim(serial.value))
    having count(*) > 1
  ) then
    raise exception 'لا تكرر الرقم التسلسلي في الطلب نفسه';
  end if;

  for v_assignment in
    select assignment.value
    from jsonb_array_elements(p_assignments) assignment(value)
    order by (assignment.value ->> 'itemId')::bigint
  loop
    select * into v_item
    from public.order_items
    where id = (v_assignment ->> 'itemId')::bigint
      and order_id = p_order_id;
    if not found or v_item.product_id is null then
      raise exception 'تعذر ربط أحد أصناف الطلب بمنتجه';
    end if;

    select * into v_product
    from public.products
    where id = v_item.product_id;
    if not found then raise exception 'المنتج المرتبط بالطلب غير موجود'; end if;
    v_warranty_months := greatest(0, coalesce(v_product.warranty_months, 0));
    if v_item.variant_id is not null then
      select * into v_variant
      from public.product_variants
      where id = v_item.variant_id and product_id = v_item.product_id;
      if not found then raise exception 'لون المنتج المرتبط بالطلب غير موجود'; end if;
    end if;

    v_serial_numbers := v_assignment -> 'serialNumbers';
    for v_serial_text in
      select btrim(serial.value)
      from jsonb_array_elements_text(v_serial_numbers) serial(value)
    loop
      insert into public.warranty_serials (
        serial_number, product_id, variant_id, status, order_item_id,
        warranty_months, warranty_expires_on
      ) values (
        upper(v_serial_text), v_item.product_id, v_item.variant_id, 'reserved',
        v_item.id, v_warranty_months, null
      )
      on conflict do nothing;

      select * into v_serial
      from public.warranty_serials
      where upper(btrim(serial_number)) = upper(v_serial_text)
      for update;
      if not found then raise exception 'تعذر تسجيل الرقم التسلسلي'; end if;

      if v_serial.status = 'available'
         and v_serial.product_id = v_item.product_id
         and v_serial.variant_id is not distinct from v_item.variant_id then
        update public.warranty_serials
        set status = 'reserved',
            order_item_id = v_item.id,
            manual_sale_item_id = null,
            warranty_months = v_warranty_months,
            warranty_expires_on = null
        where id = v_serial.id;
      elsif v_serial.status = 'reserved'
         and v_serial.order_item_id = v_item.id
         and v_serial.product_id = v_item.product_id
         and v_serial.variant_id is not distinct from v_item.variant_id then
        null;
      else
        raise exception 'الرقم التسلسلي % مستخدم أو مرتبط بمنتج آخر', v_serial_text;
      end if;
    end loop;
  end loop;
end;
$$;

create function public.prepare_order_with_warranty_serials(p_order_id uuid, p_assignments jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select status into v_status
  from public.orders
  where id = p_order_id
  for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if v_status <> 'confirmed'::public.order_status then
    raise exception 'يجب تأكيد الطلب قبل إدخال الأرقام وتجهيزه';
  end if;

  perform public.assign_order_warranty_serials(p_order_id, p_assignments);
  update public.orders
  set status = 'processing'::public.order_status,
      rejection_reason = null
  where id = p_order_id;
end;
$$;

create function public.deliver_order_with_warranty_serials(p_order_id uuid, p_assignments jsonb default '[]'::jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
  v_missing boolean;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select status into v_status
  from public.orders
  where id = p_order_id
  for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if v_status <> 'shipped'::public.order_status then
    raise exception 'لا يمكن إتمام التسليم قبل إرسال الطلب للتوصيل';
  end if;

  select exists (
    select 1
    from public.order_items item
    left join public.warranty_serials serial
      on serial.order_item_id = item.id and serial.status = 'reserved'
    where item.order_id = p_order_id
    group by item.id, item.quantity
    having count(serial.id) <> item.quantity
  ) into v_missing;
  if v_missing then
    perform public.assign_order_warranty_serials(p_order_id, p_assignments);
  end if;

  update public.orders
  set status = 'delivered'::public.order_status,
      rejection_reason = null
  where id = p_order_id;
end;
$$;

create function public.guard_order_warranty_serials()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and new.status in (
       'processing'::public.order_status,
       'shipped'::public.order_status,
       'delivered'::public.order_status
     )
     and exists (
       select 1
       from public.order_items item
       left join public.warranty_serials serial
         on serial.order_item_id = item.id and serial.status = 'reserved'
       where item.order_id = new.id
       group by item.id, item.quantity
       having count(serial.id) <> item.quantity
     ) then
    raise exception 'أدخل رقماً تسلسلياً لكل قطعة قبل تجهيز الطلب أو توصيله';
  end if;
  return new;
end;
$$;

create trigger orders_warranty_serials_guard
  before update of status on public.orders
  for each row execute function public.guard_order_warranty_serials();

create function public.handle_order_warranty_serials()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice_id uuid;
  v_sale_date date := (pg_catalog.clock_timestamp() at time zone 'Africa/Tripoli')::date;
begin
  if new.status = 'delivered'::public.order_status then
    insert into public.warranty_invoices (
      order_id, customer_name, customer_phone, customer_city, sale_date, currency
    ) values (
      new.id, new.customer_name, new.phone, new.city_name, v_sale_date, new.payment_currency
    )
    on conflict (order_id) do nothing
    returning id into v_invoice_id;

    if v_invoice_id is null then
      select id into v_invoice_id
      from public.warranty_invoices
      where order_id = new.id;
    end if;

    update public.warranty_serials serial
    set status = 'sold',
        warranty_expires_on = case
          when serial.warranty_months > 0 then (v_sale_date + pg_catalog.make_interval(months => serial.warranty_months))::date
          else null
        end
    from public.order_items item
    where item.order_id = new.id
      and serial.order_item_id = item.id
      and serial.status = 'reserved';

    insert into public.warranty_invoice_items (
      invoice_id, serial_id, product_id, variant_id, product_name, variant_name,
      sku, serial_number, warranty_months, warranty_expires_on
    )
    select
      v_invoice_id,
      serial.id,
      item.product_id,
      item.variant_id,
      item.product_name,
      variant.color_name,
      coalesce(variant.sku, product.sku),
      serial.serial_number,
      serial.warranty_months,
      serial.warranty_expires_on
    from public.order_items item
    join public.warranty_serials serial
      on serial.order_item_id = item.id and serial.status = 'sold'
    left join public.products product on product.id = item.product_id
    left join public.product_variants variant on variant.id = item.variant_id
    where item.order_id = new.id
    on conflict (serial_id) do nothing;
  elsif new.status = 'not_delivered'::public.order_status then
    update public.warranty_serials serial
    set status = 'available',
        order_item_id = null,
        warranty_months = 0,
        warranty_expires_on = null
    from public.order_items item
    where item.order_id = new.id
      and serial.order_item_id = item.id
      and serial.status = 'reserved';
  end if;
  return new;
end;
$$;

create trigger orders_warranty_serials_status_change
  after update of status on public.orders
  for each row
  when (old.status is distinct from new.status)
  execute function public.handle_order_warranty_serials();

alter function public.record_external_sale_with_customer(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
)
  rename to record_external_sale_with_customer_untracked;

revoke all on function public.record_external_sale_with_customer_untracked(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) from public, anon, authenticated, service_role;

create function public.record_external_sale_with_warranty(
  p_customer_name text,
  p_customer_phone text,
  p_customer_city text,
  p_payment_method public.payment_method,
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
  v_invoice_id uuid;
  v_existing_serials text[];
  v_incoming_serials text[];
  v_existing_assignments text[];
  v_incoming_assignments text[];
  v_item jsonb;
  v_item_id bigint;
  v_product_id bigint;
  v_variant_id bigint;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_sale_item public.manual_sale_items%rowtype;
  v_serial_text text;
  v_serial public.warranty_serials%rowtype;
  v_invoice_number text;
  v_warranty_months integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'أدخل رقماً تسلسلياً صحيحاً لكل قطعة مباعة';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) item(value)
    where coalesce(item.value ->> 'productId', '') !~ '^[1-9][0-9]*$'
       or coalesce(item.value ->> 'quantity', '') !~ '^[1-9][0-9]*$'
       or coalesce(jsonb_typeof(item.value -> 'serialNumbers'), 'null') <> 'array'
  ) then
    raise exception 'أدخل رقماً تسلسلياً صحيحاً لكل قطعة مباعة';
  end if;

  if exists (
       select 1
       from jsonb_array_elements(p_items) item(value)
       cross join lateral jsonb_array_elements(item.value -> 'serialNumbers') serial(value)
       where jsonb_typeof(serial.value) <> 'string'
          or char_length(btrim(serial.value #>> '{}')) not between 1 and 120
     ) then
    raise exception 'أدخل رقماً تسلسلياً صحيحاً لكل قطعة مباعة';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item(value)
    where jsonb_array_length(item.value -> 'serialNumbers')
       <> (item.value ->> 'quantity')::integer
  ) then
    raise exception 'عدد الأرقام التسلسلية يجب أن يساوي كمية كل منتج';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item(value)
    cross join lateral jsonb_array_elements_text(item.value -> 'serialNumbers') serial(value)
    group by upper(btrim(serial.value))
    having count(*) > 1
  ) then
    raise exception 'لا تكرر الرقم التسلسلي في عملية البيع';
  end if;

  v_result := public.record_external_sale_with_customer_untracked(
    p_customer_name, p_customer_phone, p_customer_city, p_payment_method,
    p_idempotency_key, p_source, p_source_name, p_sale_date, p_currency,
    p_account_id, p_items
  );
  v_sale_id := (v_result ->> 'id')::uuid;

  select id into v_invoice_id
  from public.warranty_invoices
  where manual_sale_id = v_sale_id;

  select coalesce(array_agg(upper(btrim(serial.value)) order by upper(btrim(serial.value))), '{}'::text[])
  into v_incoming_serials
  from jsonb_array_elements(p_items) item(value)
  cross join lateral jsonb_array_elements_text(item.value -> 'serialNumbers') serial(value);
  select coalesce(array_agg(
    upper(btrim(serial.value)) || ':' ||
    coalesce(item.value ->> 'productId', '') || ':' ||
    coalesce(nullif(item.value ->> 'variantId', ''), '')
    order by upper(btrim(serial.value))
  ), '{}'::text[])
  into v_incoming_assignments
  from jsonb_array_elements(p_items) item(value)
  cross join lateral jsonb_array_elements_text(item.value -> 'serialNumbers') serial(value);

  if v_invoice_id is not null then
    select coalesce(array_agg(upper(btrim(item.serial_number)) order by upper(btrim(item.serial_number))), '{}'::text[])
    into v_existing_serials
    from public.warranty_invoice_items item
    where item.invoice_id = v_invoice_id;
    select coalesce(array_agg(
      upper(btrim(item.serial_number)) || ':' ||
      coalesce(item.product_id::text, '') || ':' ||
      coalesce(item.variant_id::text, '')
      order by upper(btrim(item.serial_number))
    ), '{}'::text[])
    into v_existing_assignments
    from public.warranty_invoice_items item
    where item.invoice_id = v_invoice_id;
    if v_existing_serials is distinct from v_incoming_serials
       or v_existing_assignments is distinct from v_incoming_assignments then
      raise exception 'مفتاح البيع مستخدم بأرقام تسلسلية مختلفة';
    end if;
    select invoice_number into v_invoice_number from public.warranty_invoices where id = v_invoice_id;
    return v_result || jsonb_build_object('warranty_invoice_id', v_invoice_id, 'warranty_invoice_number', v_invoice_number);
  end if;

  insert into public.warranty_invoices (
    manual_sale_id, customer_name, customer_phone, customer_city, sale_date, currency
  )
  select id, customer_name, customer_phone, customer_city, sale_date, currency
  from public.manual_sales
  where id = v_sale_id
  returning id, invoice_number into v_invoice_id, v_invoice_number;
  if v_invoice_id is null then raise exception 'تعذر إنشاء فاتورة الضمان'; end if;

  for v_item in select item.value from jsonb_array_elements(p_items) item(value)
  loop
    v_product_id := (v_item ->> 'productId')::bigint;
    v_variant_id := nullif(v_item ->> 'variantId', '')::bigint;
    select * into v_sale_item
    from public.manual_sale_items
    where sale_id = v_sale_id
      and product_id = v_product_id
      and variant_id is not distinct from v_variant_id;
    if not found then raise exception 'تعذر مطابقة المنتج مع فاتورة البيع'; end if;

    select * into v_product from public.products where id = v_product_id;
    if not found then raise exception 'المنتج غير موجود'; end if;
    v_warranty_months := greatest(0, coalesce(v_product.warranty_months, 0));
    if v_variant_id is not null then
      select * into v_variant
      from public.product_variants
      where id = v_variant_id and product_id = v_product_id;
      if not found then raise exception 'لون المنتج غير موجود'; end if;
    end if;

    for v_serial_text in
      select btrim(serial.value)
      from jsonb_array_elements_text(v_item -> 'serialNumbers') serial(value)
    loop
      insert into public.warranty_serials (
        serial_number, product_id, variant_id, status, manual_sale_item_id,
        warranty_months, warranty_expires_on
      ) values (
        upper(v_serial_text), v_product_id, v_variant_id, 'sold', v_sale_item.id,
        v_warranty_months,
        case when v_warranty_months > 0
          then (p_sale_date + pg_catalog.make_interval(months => v_warranty_months))::date
          else null
        end
      )
      on conflict do nothing;

      select * into v_serial
      from public.warranty_serials
      where upper(btrim(serial_number)) = upper(v_serial_text)
      for update;
      if not found then raise exception 'تعذر تسجيل الرقم التسلسلي'; end if;

      if v_serial.status = 'available'
         and v_serial.product_id = v_product_id
         and v_serial.variant_id is not distinct from v_variant_id then
        update public.warranty_serials
        set status = 'sold',
            order_item_id = null,
            manual_sale_item_id = v_sale_item.id,
            warranty_months = v_warranty_months,
            warranty_expires_on = case when v_warranty_months > 0
              then (p_sale_date + pg_catalog.make_interval(months => v_warranty_months))::date
              else null
            end
        where id = v_serial.id;
      elsif v_serial.status <> 'sold' or v_serial.manual_sale_item_id <> v_sale_item.id then
        raise exception 'الرقم التسلسلي % مستخدم أو مرتبط بمنتج آخر', v_serial_text;
      end if;

      insert into public.warranty_invoice_items (
        invoice_id, serial_id, product_id, variant_id, product_name, variant_name,
        sku, serial_number, warranty_months, warranty_expires_on
      ) values (
        v_invoice_id, v_serial.id, v_product_id, v_variant_id, v_sale_item.product_name,
        v_sale_item.variant_name, v_sale_item.sku, v_serial.serial_number,
        v_warranty_months, v_serial.warranty_expires_on
      );
    end loop;
  end loop;

  return v_result || jsonb_build_object('warranty_invoice_id', v_invoice_id, 'warranty_invoice_number', v_invoice_number);
end;
$$;

create function public.record_external_sale_with_customer(
  p_customer_name text,
  p_customer_phone text,
  p_customer_city text,
  p_payment_method public.payment_method,
  p_idempotency_key uuid,
  p_source text,
  p_source_name text,
  p_sale_date date,
  p_currency text,
  p_account_id text,
  p_items jsonb
)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.record_external_sale_with_warranty(
    p_customer_name, p_customer_phone, p_customer_city, p_payment_method,
    p_idempotency_key, p_source, p_source_name, p_sale_date, p_currency,
    p_account_id, p_items
  );
$$;

create function public.save_order_warranty_serials(p_order_id uuid, p_assignments jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  select status into v_status
  from public.orders
  where id = p_order_id
  for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if v_status not in ('processing'::public.order_status, 'shipped'::public.order_status) then
    raise exception 'يمكن تسجيل الأرقام للطلب المجهز أو الجاري توصيله فقط';
  end if;
  perform public.assign_order_warranty_serials(p_order_id, p_assignments);
end;
$$;

revoke all on function public.assign_order_warranty_serials(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.prepare_order_with_warranty_serials(uuid, jsonb) from public, anon;
revoke all on function public.deliver_order_with_warranty_serials(uuid, jsonb) from public, anon;
revoke all on function public.save_order_warranty_serials(uuid, jsonb) from public, anon;
grant execute on function public.prepare_order_with_warranty_serials(uuid, jsonb) to authenticated;
grant execute on function public.deliver_order_with_warranty_serials(uuid, jsonb) to authenticated;
grant execute on function public.save_order_warranty_serials(uuid, jsonb) to authenticated;
revoke execute on function public.record_external_sale_with_customer(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.record_external_sale_with_customer(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) to authenticated;
revoke execute on function public.record_external_sale_with_warranty(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.record_external_sale_with_warranty(
  text, text, text, public.payment_method, uuid, text, text, date, text, text, jsonb
) to authenticated;

notify pgrst, 'reload schema';
commit;
