create or replace function public.save_product_variants(p_product_id bigint, p_variants jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_variant_id bigint;
  v_color_name text;
  v_color_hex text;
  v_sku text;
  v_image_path text;
  v_stock integer;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'المنتج غير موجود';
  end if;
  if p_variants is null or jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) > 24 then
    raise exception 'عدد الألوان غير صالح';
  end if;
  if (select count(*) from jsonb_array_elements(p_variants))
     <> (select count(distinct lower(trim(e ->> 'color_name'))) from jsonb_array_elements(p_variants) e) then
    raise exception 'لا تكرر اسم اللون للمنتج نفسه';
  end if;
  if (select count(*) from jsonb_array_elements(p_variants) where nullif(value ->> 'variant_id', '') is not null)
     <> (select count(distinct ((value ->> 'variant_id')::bigint)) from jsonb_array_elements(p_variants) where nullif(value ->> 'variant_id', '') is not null) then
    raise exception 'بيانات الألوان غير صالحة';
  end if;

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_variant_id := nullif(v_item ->> 'variant_id', '')::bigint;
    v_color_name := trim(coalesce(v_item ->> 'color_name', ''));
    v_color_hex := trim(coalesce(v_item ->> 'color_hex', ''));
    v_sku := nullif(trim(v_item ->> 'sku'), '');
    v_image_path := trim(coalesce(v_item ->> 'image_path', ''));
    v_stock := coalesce((v_item ->> 'stock')::integer, -1);
    if char_length(v_color_name) not between 1 and 60
       or v_color_hex !~ '^#[0-9A-Fa-f]{6}$'
       or char_length(v_image_path) not between 1 and 500
       or v_image_path not like 'products/%'
       or (v_sku is not null and char_length(v_sku) > 60)
       or v_stock < 0 or v_stock > 1000000 then
      raise exception 'أدخل اسم اللون وصورته ومخزونه بشكل صحيح';
    end if;
    if v_variant_id is not null and not exists (
      select 1 from public.product_variants where id = v_variant_id and product_id = p_product_id
    ) then
      raise exception 'أحد الألوان لا يتبع هذا المنتج';
    end if;
  end loop;

  if exists (
    select 1
    from public.product_variants v
    where v.product_id = p_product_id
      and v.is_active
      and v.stock > 0
      and not exists (
        select 1 from jsonb_array_elements(p_variants) e
        where nullif(e ->> 'variant_id', '')::bigint = v.id
      )
  ) then
    raise exception 'لا يمكن حذف لون له مخزون؛ صفّر مخزونه أو أعده للقائمة أولاً';
  end if;

  -- Deactivate omitted zero-stock rows before inserting new variants, so new rows remain active.
  update public.product_variants v
  set is_active = false
  where v.product_id = p_product_id and v.is_active
    and not exists (
      select 1 from jsonb_array_elements(p_variants) e
      where nullif(e ->> 'variant_id', '')::bigint = v.id
    );

  for v_item in select value from jsonb_array_elements(p_variants)
  loop
    v_variant_id := nullif(v_item ->> 'variant_id', '')::bigint;
    v_color_name := trim(v_item ->> 'color_name');
    v_color_hex := trim(v_item ->> 'color_hex');
    v_sku := nullif(trim(v_item ->> 'sku'), '');
    v_image_path := trim(v_item ->> 'image_path');
    v_stock := (v_item ->> 'stock')::integer;
    if v_variant_id is null then
      insert into public.product_variants (product_id, color_name, color_hex, sku, image_path, stock)
      values (p_product_id, v_color_name, v_color_hex, v_sku, v_image_path, v_stock);
    else
      update public.product_variants
      set color_name = v_color_name, color_hex = v_color_hex, sku = v_sku,
          image_path = v_image_path, stock = v_stock, is_active = true
      where id = v_variant_id and product_id = p_product_id;
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
