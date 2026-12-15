create or replace function public.create_shipment_product_from_details(
  p_product jsonb,
  p_shipment_quantity integer
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_product_id bigint;
  v_name text;
  v_slug text;
  v_sku text;
  v_category_id bigint;
  v_brand_id bigint;
  v_description text;
  v_price_usd numeric(10, 2);
  v_discount_percent smallint;
  v_warranty_months smallint;
  v_offer_ends_at timestamptz;
  v_is_featured boolean;
  v_is_active boolean;
  v_specs jsonb;
  v_images jsonb;
  v_variants jsonb;
  v_variant_quantity bigint;
  v_image text;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_product is null or jsonb_typeof(p_product) <> 'object' then
    raise exception 'أدخل بيانات المنتج الجديد';
  end if;
  if p_shipment_quantity is null or p_shipment_quantity <= 0 or p_shipment_quantity > 1000000 then
    raise exception 'كمية الشحنة غير صحيحة';
  end if;

  v_name := trim(coalesce(p_product ->> 'name', ''));
  v_slug := trim(coalesce(p_product ->> 'slug', ''));
  v_sku := nullif(trim(p_product ->> 'sku'), '');
  v_category_id := coalesce((p_product ->> 'category_id')::bigint, 0);
  v_brand_id := nullif(p_product ->> 'brand_id', '')::bigint;
  v_description := nullif(trim(coalesce(p_product ->> 'description', '')), '');
  v_price_usd := coalesce((p_product ->> 'price_usd')::numeric, 0);
  v_discount_percent := coalesce((p_product ->> 'discount_percent')::smallint, -1);
  v_warranty_months := coalesce((p_product ->> 'warranty_months')::smallint, -1);
  v_offer_ends_at := nullif(p_product ->> 'offer_ends_at', '')::timestamptz;
  v_is_featured := coalesce((p_product ->> 'is_featured')::boolean, false);
  v_is_active := coalesce((p_product ->> 'is_active')::boolean, true);
  v_specs := coalesce(p_product -> 'specs', '[]'::jsonb);
  v_images := coalesce(p_product -> 'images', '[]'::jsonb);
  v_variants := coalesce(p_product -> 'variants', '[]'::jsonb);

  if char_length(v_name) not between 3 and 200
     or char_length(v_slug) not between 2 and 120
     or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or (v_sku is not null and char_length(v_sku) > 60)
     or v_category_id <= 0
     or v_price_usd <= 0 or v_price_usd > 1000000
     or v_discount_percent not between 0 and 90
     or v_warranty_months not between 0 and 120
     or char_length(coalesce(v_description, '')) > 5000 then
    raise exception 'تحقق من اسم المنتج ورابطه وسعره وبياناته الأساسية';
  end if;
  if not exists (select 1 from public.categories where id = v_category_id and is_active) then
    raise exception 'فئة المنتج غير موجودة أو غير نشطة';
  end if;
  if v_brand_id is not null and not exists (select 1 from public.brands where id = v_brand_id and is_active) then
    raise exception 'الماركة غير موجودة أو غير نشطة';
  end if;
  if jsonb_typeof(v_specs) <> 'array' or jsonb_array_length(v_specs) > 40 then
    raise exception 'عدد المواصفات غير صالح';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_specs) e
    where char_length(trim(coalesce(e ->> 'key', ''))) > 60
       or char_length(trim(coalesce(e ->> 'value', ''))) > 200
  ) then
    raise exception 'إحدى المواصفات أطول من المسموح';
  end if;
  if jsonb_typeof(v_images) <> 'array' or jsonb_array_length(v_images) > 12 then
    raise exception 'عدد صور المنتج غير صالح';
  end if;
  for v_image in select jsonb_array_elements_text(v_images)
  loop
    if char_length(v_image) not between 1 and 500 or v_image not like 'products/%' then
      raise exception 'مسار صورة المنتج غير صالح';
    end if;
  end loop;
  if jsonb_typeof(v_variants) <> 'array' or jsonb_array_length(v_variants) > 24 then
    raise exception 'عدد ألوان المنتج غير صالح';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_variants) e
    where coalesce((e ->> 'shipment_quantity')::integer, -1) < 0
       or coalesce((e ->> 'shipment_quantity')::integer, -1) > 1000000
  ) then
    raise exception 'كمية اللون غير صحيحة';
  end if;
  select coalesce(sum(coalesce((e ->> 'shipment_quantity')::integer, 0)), 0)
    into v_variant_quantity
  from jsonb_array_elements(v_variants) e;
  if v_variant_quantity > p_shipment_quantity then
    raise exception 'مجموع القطع الموزعة على الألوان أكبر من كمية الشحنة';
  end if;
  if (
    select count(*) from jsonb_array_elements(v_variants)
  ) <> (
    select count(distinct lower(trim(e ->> 'color_name'))) from jsonb_array_elements(v_variants) e
  ) then
    raise exception 'لا تكرر اسم اللون للمنتج نفسه';
  end if;

  select coalesce(
    jsonb_object_agg(trim(e ->> 'key'), trim(e ->> 'value')),
    '{}'::jsonb
  )
  into v_specs
  from jsonb_array_elements(v_specs) e
  where trim(coalesce(e ->> 'key', '')) <> ''
    and trim(coalesce(e ->> 'value', '')) <> '';

  insert into public.products (
    category_id, brand_id, name, slug, sku, description, price_usd, discount_percent,
    stock, unassigned_stock, specs, warranty_months, is_featured, is_active, offer_ends_at
  ) values (
    v_category_id, v_brand_id, v_name, v_slug, v_sku, v_description, v_price_usd, v_discount_percent,
    0, 0, v_specs, v_warranty_months, v_is_featured, v_is_active, v_offer_ends_at
  ) returning id into v_product_id;

  insert into public.product_images (product_id, path, alt, sort_order)
  select v_product_id, image_path, v_name, (image_index - 1)::integer
  from jsonb_array_elements_text(v_images) with ordinality as image_rows(image_path, image_index);

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'variant_id', null,
      'color_name', e ->> 'color_name',
      'color_hex', e ->> 'color_hex',
      'sku', nullif(trim(e ->> 'sku'), ''),
      'image_path', e ->> 'image_path',
      'stock', 0
    )),
    '[]'::jsonb
  )
  into v_variants
  from jsonb_array_elements(v_variants) e;
  perform public.save_product_variants(v_product_id, v_variants);

  return v_product_id;
end;
$$;

create or replace function public.receive_inventory_shipment_usd_idempotent(
  p_supplier_id bigint,
  p_invoice_ref text,
  p_received_on date,
  p_shipping_cost_usd numeric,
  p_customs_cost_usd numeric,
  p_notes text,
  p_items jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_existing_payload jsonb;
  v_receipt_id uuid;
  v_items_for_receive jsonb := '[]'::jsonb;
  v_item jsonb;
  v_new_product jsonb;
  v_variant_item jsonb;
  v_normalized_item jsonb;
  v_sku text;
  v_variant_sku text;
  v_match_id bigint;
  v_variant_id bigint;
  v_match_active boolean;
  v_quantity integer;
  v_allocated_quantity integer;
  v_variant_quantity integer;
  v_matched_existing_items integer := 0;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_idempotency_key is null then raise exception 'معرّف طلب الشحنة مطلوب'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضف صنفاً واحداً على الأقل إلى الشحنة';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_idempotency_key::text, 0)
  );

  v_payload := pg_catalog.jsonb_build_object(
    'supplier_id', p_supplier_id,
    'invoice_ref', coalesce(p_invoice_ref, ''),
    'received_on', p_received_on,
    'shipping_cost_usd', p_shipping_cost_usd,
    'customs_cost_usd', p_customs_cost_usd,
    'notes', coalesce(p_notes, ''),
    'items', p_items
  );

  select receipt_id, request_payload
    into v_receipt_id, v_existing_payload
  from private.inventory_receipt_idempotency
  where idempotency_key = p_idempotency_key;
  if found then
    if v_existing_payload is distinct from v_payload then
      raise exception 'معرّف الشحنة مستخدم لبيانات مختلفة؛ حدّث الصفحة قبل إعادة المحاولة';
    end if;
    return pg_catalog.jsonb_build_object('receipt_id', v_receipt_id, 'already_processed', true);
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if nullif(v_item ->> 'product_id', '') is not null then
      v_items_for_receive := v_items_for_receive || pg_catalog.jsonb_build_array(v_item);
    else
      if coalesce(jsonb_typeof(v_item -> 'new_product'), '') <> 'object' then
        raise exception 'أدخل بيانات المنتج الجديد';
      end if;
      v_new_product := v_item -> 'new_product';
      v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
      if v_quantity <= 0 or v_quantity > 1000000 then raise exception 'كمية الشحنة غير صحيحة'; end if;

      v_sku := nullif(trim(v_new_product ->> 'sku'), '');
      v_match_id := null;
      v_match_active := null;
      if v_sku is not null then
        select id, is_active
          into v_match_id, v_match_active
        from public.products
        where sku = v_sku
        for update;
        if found and not v_match_active then
          raise exception 'المنتج المطابق لرمز SKU غير نشط؛ اختر منتجاً نشطاً';
        end if;
      end if;

      if v_match_id is null then
        v_match_id := public.create_shipment_product_from_details(v_new_product, v_quantity);
      else
        v_matched_existing_items := v_matched_existing_items + 1;
      end if;

      select coalesce(sum(coalesce((e ->> 'shipment_quantity')::integer, 0)), 0)
        into v_allocated_quantity
      from jsonb_array_elements(coalesce(v_new_product -> 'variants', '[]'::jsonb)) e;
      if v_allocated_quantity > v_quantity then
        raise exception 'مجموع القطع الموزعة على الألوان أكبر من كمية الشحنة';
      end if;
      v_allocated_quantity := 0;

      for v_variant_item in
        select value from jsonb_array_elements(coalesce(v_new_product -> 'variants', '[]'::jsonb))
      loop
        v_variant_quantity := coalesce((v_variant_item ->> 'shipment_quantity')::integer, 0);
        if v_variant_quantity = 0 then continue; end if;

        v_variant_sku := nullif(trim(v_variant_item ->> 'sku'), '');
        v_variant_id := null;
        if v_match_active then
          if v_variant_sku is not null then
            select id into v_variant_id
            from public.product_variants
            where product_id = v_match_id and is_active and sku = v_variant_sku
            for update;
          else
            select id into v_variant_id
            from public.product_variants
            where product_id = v_match_id
              and is_active
              and lower(trim(color_name)) = lower(trim(v_variant_item ->> 'color_name'))
            for update;
          end if;
          if v_variant_id is null then
            raise exception 'لون SKU المطابق غير موجود في المنتج الحالي؛ اختر اللون الموجود من قائمة المنتجات';
          end if;
        else
          select id into v_variant_id
          from public.product_variants
          where product_id = v_match_id
            and is_active
            and lower(trim(color_name)) = lower(trim(v_variant_item ->> 'color_name'))
          for update;
          if v_variant_id is null then raise exception 'تعذر ربط كمية الشحنة بلون المنتج الجديد'; end if;
        end if;

        v_normalized_item := pg_catalog.jsonb_build_object(
          'product_id', v_match_id,
          'variant_id', v_variant_id,
          'quantity', v_variant_quantity,
          'unit_cost_usd', v_item -> 'unit_cost_usd'
        );
        v_items_for_receive := v_items_for_receive || pg_catalog.jsonb_build_array(v_normalized_item);
        v_allocated_quantity := v_allocated_quantity + v_variant_quantity;
      end loop;

      if v_quantity > v_allocated_quantity then
        v_normalized_item := pg_catalog.jsonb_build_object(
          'product_id', v_match_id,
          'variant_id', null,
          'quantity', v_quantity - v_allocated_quantity,
          'unit_cost_usd', v_item -> 'unit_cost_usd'
        );
        v_items_for_receive := v_items_for_receive || pg_catalog.jsonb_build_array(v_normalized_item);
      end if;
    end if;
    if jsonb_array_length(v_items_for_receive) > 100 then
      raise exception 'قسّم الشحنة إلى عدد أصناف أقل من 100 بعد توزيع الألوان';
    end if;
  end loop;

  v_receipt_id := public.receive_inventory_shipment_usd(
    p_supplier_id,
    p_invoice_ref,
    p_received_on,
    p_shipping_cost_usd,
    p_customs_cost_usd,
    p_notes,
    v_items_for_receive
  );

  insert into private.inventory_receipt_idempotency (idempotency_key, receipt_id, request_payload)
  values (p_idempotency_key, v_receipt_id, v_payload);

  return pg_catalog.jsonb_build_object(
    'receipt_id', v_receipt_id,
    'already_processed', false,
    'matched_existing_items', v_matched_existing_items
  );
end;
$$;

revoke execute on function public.create_shipment_product_from_details(jsonb, integer)
  from public, anon, authenticated, service_role;
revoke execute on function public.receive_inventory_shipment_usd(bigint, text, date, numeric, numeric, text, jsonb)
  from public, anon, authenticated, service_role;
revoke execute on function public.receive_inventory_shipment_usd_idempotent(bigint, text, date, numeric, numeric, text, jsonb, uuid)
  from public, anon, service_role;
grant execute on function public.receive_inventory_shipment_usd_idempotent(bigint, text, date, numeric, numeric, text, jsonb, uuid)
  to authenticated;

notify pgrst, 'reload schema';
