begin;

-- Store only bucket-scoped hashes; no username, coupon, or client address is persisted.
create table public.security_rate_limits (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('admin_login', 'coupon')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index security_rate_limits_lookup_idx
  on public.security_rate_limits (bucket, key_hash, created_at desc);

alter table public.security_rate_limits enable row level security;
revoke all on public.security_rate_limits from public, anon, authenticated;
grant all on public.security_rate_limits to service_role;

-- Hidden products are only shown in Coming Soon when an owner explicitly opts in.
alter table public.products
  add column show_in_coming_soon boolean not null default false;

update public.products
set show_in_coming_soon = true
where not is_active;

comment on column public.products.show_in_coming_soon is
  'Controls whether an inactive product is intentionally shown in the public Coming Soon section.';

comment on table public.products is
  'Storefront-readable columns are explicitly granted in 20261222000100_security_review_fixes.sql; add future public product columns to that grant intentionally.';

-- Revoke table-wide and any old column-level read grants before allowing only
-- the exact storefront fields. Private management fields stay inaccessible.
revoke select on public.products from public, anon, authenticated;
revoke select (
  id, category_id, brand_id, name, slug, sku, description, price, sale_price,
  price_usd, discount_percent, quantity_offer_min_quantity,
  quantity_offer_price_usd, stock, unassigned_stock, specs, warranty_months,
  is_featured, is_active, offer_ends_at, sold_count, rating_avg, rating_count,
  show_stock_quantity, created_at, updated_at, search_text, created_by,
  reorder_threshold, is_low_stock, show_in_coming_soon
) on public.products from public, anon, authenticated;

grant select (
  id, category_id, brand_id, name, slug, sku, description, price, sale_price,
  price_usd, discount_percent, quantity_offer_min_quantity,
  quantity_offer_price_usd, stock, unassigned_stock, specs, warranty_months,
  is_featured, is_active, offer_ends_at, sold_count, rating_avg, rating_count,
  show_stock_quantity, created_at, updated_at, search_text
) on public.products to anon, authenticated;

revoke select on public.bundle_offers from public, anon, authenticated;
revoke select (
  id, name, description, price_lyd, price_usd, starts_at, ends_at, is_active,
  created_at, updated_at, created_by
) on public.bundle_offers from public, anon, authenticated;

grant select (
  id, name, description, price_lyd, price_usd, starts_at, ends_at, is_active,
  created_at, updated_at
) on public.bundle_offers to anon, authenticated;

-- The old RPC returned SETOF products, which included administrative columns.
-- Return only the fields needed by instant search and fetch images separately.
drop function public.search_products(text, integer);

create function public.search_products(p_query text, p_limit integer default 8)
returns table (
  id bigint,
  name text,
  slug text,
  price integer,
  sale_price integer,
  price_usd numeric,
  discount_percent smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select public.normalize_search(left(trim(p_query), 80)) as term)
  select p.id, p.name, p.slug, p.price, p.sale_price, p.price_usd, p.discount_percent
  from public.products p, q
  where p.is_active
    and length(q.term) >= 2
    and (
      p.search_text like '%' || q.term || '%'
      or extensions.word_similarity(q.term, p.search_text) > 0.4
    )
  order by (p.search_text like '%' || q.term || '%') desc,
           extensions.word_similarity(q.term, p.search_text) desc,
           p.sold_count desc
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.search_products(text, integer)
  from public, anon, authenticated;
grant execute on function public.search_products(text, integer)
  to anon, authenticated, service_role;

-- Coupon validation is now available only to the trusted server-side client.
revoke execute on function public.validate_coupon(text, integer)
  from public, anon, authenticated;
grant execute on function public.validate_coupon(text, integer) to service_role;

-- Check authorization before reading or locking an order, so its status cannot
-- be inferred by a signed-in user without admin rights.
create or replace function public.save_order_warranty_serials(
  p_order_id uuid,
  p_assignments jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;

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

revoke all on function public.save_order_warranty_serials(uuid, jsonb)
  from public, anon;
grant execute on function public.save_order_warranty_serials(uuid, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;
