begin;

-- A combo discount is calculated while order_items are inserted during checkout.
-- Mark that trusted internal adjustment so the post-creation amount guard does
-- not reject the valid checkout update.
do $$
declare
  v_function regprocedure := 'public.apply_bundle_offer_discount()'::regprocedure;
  v_definition text;
  v_updated text;
begin
  select pg_catalog.pg_get_functiondef(v_function) into v_definition;

  v_updated := replace(
    v_definition,
    '  if v_accounting_discount > 0 or v_savings_usd > 0 then' || chr(10) ||
    '    update public.orders o',
    '  if v_accounting_discount > 0 or v_savings_usd > 0 then' || chr(10) ||
    '    perform pg_catalog.set_config(''app.quantity_offer_adjustment'', ''on'', true);' || chr(10) ||
    '    update public.orders o'
  );

  if v_updated = v_definition then
    raise exception 'Could not enable the protected checkout adjustment for combo discounts';
  end if;

  v_definition := v_updated;
  v_updated := replace(
    v_definition,
    '    where o.id = v_order_id;' || chr(10) ||
    '  end if;' || chr(10) ||
    '  return null;',
    '    where o.id = v_order_id;' || chr(10) ||
    '    perform pg_catalog.set_config(''app.quantity_offer_adjustment'', '''', true);' || chr(10) ||
    '  end if;' || chr(10) ||
    '  return null;'
  );

  if v_updated = v_definition then
    raise exception 'Could not restore the checkout amount guard after combo discounts';
  end if;

  execute v_updated;
end;
$$;

commit;
