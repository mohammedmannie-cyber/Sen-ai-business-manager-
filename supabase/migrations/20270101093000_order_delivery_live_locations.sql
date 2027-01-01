-- Live delivery location sharing for authenticated shop orders.
-- The shop owner is the initial location publisher; customer reads are limited
-- to their own authenticated order while sharing is enabled and the order is active.
create table if not exists public.order_delivery_locations (
  order_id uuid primary key references public.business_orders(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  customer_user_id uuid references auth.users(id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  sharing boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.order_delivery_locations enable row level security;

drop policy if exists "Shop owners manage delivery location" on public.order_delivery_locations;
create policy "Shop owners manage delivery location" on public.order_delivery_locations
for all to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.business_orders o
    where o.id = order_delivery_locations.order_id
      and o.owner_id = (select auth.uid())
      and o.status not in ('completed','cancelled','blocked')
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.business_orders o
    where o.id = order_delivery_locations.order_id
      and o.owner_id = (select auth.uid())
      and o.business_id = order_delivery_locations.business_id
      and o.status not in ('completed','cancelled','blocked')
  )
);

drop policy if exists "Customers read own delivery location" on public.order_delivery_locations;
create policy "Customers read own delivery location" on public.order_delivery_locations
for select to authenticated
using (
  customer_user_id = (select auth.uid())
  and sharing = true
  and exists (
    select 1 from public.business_orders o
    where o.id = order_delivery_locations.order_id
      and o.customer_user_id = (select auth.uid())
      and o.status not in ('completed','cancelled','blocked')
  )
);

grant select, insert, update, delete on public.order_delivery_locations to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'order_delivery_locations'
  ) then
    alter publication supabase_realtime add table public.order_delivery_locations;
  end if;
end $$;
