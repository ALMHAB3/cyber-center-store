alter table public.products
  add column show_stock_quantity boolean not null default false;

comment on column public.products.show_stock_quantity is
  'Whether storefront product cards may display the remaining inventory count.';
