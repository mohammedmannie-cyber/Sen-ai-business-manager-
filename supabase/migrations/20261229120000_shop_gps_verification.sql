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
create policy "Owners upload product photos only"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sen-ai-shop-images'
    and split_part(name, '/', 1)::uuid in (
      select b.id from public.businesses b where b.owner_id = auth.uid()
    )
    and split_part(name, '/', 2) like 'product-%'
  );
-- No client INSERT/UPDATE/DELETE policies exist for the private verification bucket.
