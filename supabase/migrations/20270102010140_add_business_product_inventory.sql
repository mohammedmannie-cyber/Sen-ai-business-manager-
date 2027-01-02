alter table public.business_products
  add column if not exists track_inventory boolean not null default false,
  add column if not exists stock_quantity integer not null default 0,
  add column if not exists low_stock_threshold integer not null default 5;

alter table public.business_products
  drop constraint if exists business_products_stock_quantity_nonnegative,
  add constraint business_products_stock_quantity_nonnegative check (stock_quantity >= 0),
  drop constraint if exists business_products_low_stock_threshold_nonnegative,
  add constraint business_products_low_stock_threshold_nonnegative check (low_stock_threshold >= 0);
