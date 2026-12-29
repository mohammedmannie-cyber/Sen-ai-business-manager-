-- Shop GPS verification foundation. Apply only after review in an isolated Supabase development project.
alter table public.businesses
  add column if not exists shop_latitude double precision,
  add column if not exists shop_longitude double precision,
  add column if not exists shop_location_accuracy_m double precision,
  add column if not exists shop_verification_status text not null default 'pending_verification',
  add column if not exists shop_verified_at timestamptz,
  add column if not exists shop_verification_photo_path text,
  add column if not exists shop_location_captured_at timestamptz;

do $$ begin
  alter table public.businesses add constraint businesses_shop_latitude_range
    check (shop_latitude is null or shop_latitude between -90 and 90);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.businesses add constraint businesses_shop_longitude_range
    check (shop_longitude is null or shop_longitude between -180 and 180);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.businesses add constraint businesses_shop_verification_status_check
    check (shop_verification_status in ('pending_verification','verified','rejected','location_change_verification_required'));
exception when duplicate_object then null; end $$;

create table if not exists public.shop_verification_submissions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  submitted_by uuid not null references auth.users(id),
  photo_path text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision not null check (accuracy_m > 0 and accuracy_m <= 50),
  captured_at timestamptz not null,
  server_received_at timestamptz not null default now(),
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  review_note text,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);

create index if not exists shop_verification_submissions_business_created_idx
  on public.shop_verification_submissions (business_id, server_received_at desc);

alter table public.shop_verification_submissions enable row level security;
revoke all on table public.shop_verification_submissions from anon, authenticated;
grant select on table public.shop_verification_submissions to authenticated;
drop policy if exists "Owners read their shop verification submissions" on public.shop_verification_submissions;
create policy "Owners read their shop verification submissions"
  on public.shop_verification_submissions for select to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- No client INSERT/UPDATE/DELETE policies: all submissions and reviews go through the authenticated Edge Function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-verification-private','shop-verification-private',false,5242880,array['image/jpeg'])
on conflict (id) do update set public=false, file_size_limit=5242880, allowed_mime_types=array['image/jpeg'];

drop policy if exists "Owners direct upload shop verification photos" on storage.objects;
drop policy if exists "sen-ai-shop-images owner upload" on storage.objects;
-- The legacy shared bucket remains available for product photos only. Shop profile and verification photos must go through the camera capture Edge Function.
drop policy if exists "Owners upload product photos only" on storage.objects;
create policy "Owners upload product photos only"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sen-ai-shop-images'
    and exists (select 1 from public.businesses b where b.id::text = split_part(name, '/', 1) and b.owner_id = auth.uid())
    and split_part(name, '/', 2) like 'product-%'
  );
-- Preserve ordinary business-avatar uploads, but reserve the shop-* path prefix for the server-side camera route.
drop policy if exists "Users upload their own business avatar" on storage.objects;
create policy "Users upload their own business avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and split_part(name, '/', 2) not like 'shop-%'
  );
-- The server-owned shop-* avatar objects cannot be overwritten or removed by clients.
drop policy if exists "Users update their own business avatars" on storage.objects;
create policy "Users update their own business avatars"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and split_part(name, '/', 2) not like 'shop-%'
  )
  with check (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and split_part(name, '/', 2) not like 'shop-%'
  );
drop policy if exists "Users delete their own business avatar" on storage.objects;
create policy "Users delete their own business avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and split_part(name, '/', 2) not like 'shop-%'
  );
-- No client INSERT/UPDATE/DELETE policies exist for the private verification bucket.


-- Customer-facing RPCs expose location only after verification approval.
drop function if exists public.search_customer_shops(text);
create function public.search_customer_shops(search_term text)
returns table(
  business_id uuid, business_name text, business_type text, city text, country text,
  profile_image_url text, shop_verification_status text, shop_latitude double precision,
  shop_longitude double precision
)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.name, b.business_type, bp.city, b.country, b.profile_image_url,
         b.shop_verification_status,
         case when b.shop_verification_status = 'verified' then b.shop_latitude else null end,
         case when b.shop_verification_status = 'verified' then b.shop_longitude else null end
  from public.businesses b
  left join public.business_profiles bp on bp.business_id = b.id
  where length(trim(coalesce(search_term, ''))) between 2 and 80
    and strpos(lower(b.name), lower(trim(search_term))) > 0
    and (bp.business_id is null or bp.store_enabled = true)
    and exists (select 1 from public.business_products p where p.business_id = b.id and p.is_active = true)
  order by (lower(b.name) = lower(trim(search_term))) desc,
           (lower(b.name) like lower(trim(search_term)) || '%') desc, b.name
  limit 10;
$$;
revoke all on function public.search_customer_shops(text) from public;
grant execute on function public.search_customer_shops(text) to anon, authenticated;

drop function if exists public.get_customer_shop(uuid);
create function public.get_customer_shop(business_id_input uuid)
returns table(
  business_id uuid, business_name text, business_type text, store_description text,
  address text, city text, country text, phone text, profile_image_url text,
  currency_code text, products jsonb, shop_verification_status text,
  shop_latitude double precision, shop_longitude double precision
)
language sql stable security definer set search_path = ''
as $$
  select b.id, b.name, b.business_type, bp.store_description, bp.address, bp.city,
         b.country, bp.phone, b.profile_image_url, coalesce(bp.currency_code,'XOF'),
         coalesce((select jsonb_agg(jsonb_build_object(
           'id',p.id,'name',p.name,'description',p.description,'price',p.price,
           'currency_code',p.currency_code,'image_url',p.image_url,'image_urls',p.image_urls
         ) order by p.created_at desc)
         from public.business_products p where p.business_id=b.id and p.is_active=true),'[]'::jsonb),
         b.shop_verification_status,
         case when b.shop_verification_status = 'verified' then b.shop_latitude else null end,
         case when b.shop_verification_status = 'verified' then b.shop_longitude else null end
  from public.businesses b
  left join public.business_profiles bp on bp.business_id = b.id
  where b.id=business_id_input
    and (bp.business_id is null or bp.store_enabled=true)
    and exists(select 1 from public.business_products p where p.business_id=b.id and p.is_active=true)
  limit 1;
$$;
revoke all on function public.get_customer_shop(uuid) from public;
grant execute on function public.get_customer_shop(uuid) to anon, authenticated;
