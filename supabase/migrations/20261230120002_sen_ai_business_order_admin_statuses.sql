alter table public.business_orders drop constraint if exists business_orders_status_check;
alter table public.business_orders add constraint business_orders_status_check
check (status = any(array['pending','confirmed','preparing','ready','completed','cancelled','blocked','refund_requested']::text[]));
