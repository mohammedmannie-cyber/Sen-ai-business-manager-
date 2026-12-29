-- SEN AI shop GPS and photo verification backend schema.
-- Shop verification images are private and uploaded/read via the Edge Function's service role only.
alter table public.businesses
  add column if not exists shop_latitude double precision,
  add column if not exists shop_longitude double precision,
  add column if not exists shop_location_accuracy_m double precision,
  add column if not exists shop_verification_status text not null default 'pending_verification',
  add column if not exists shop_verified_at timestamptz,
  add column if not exists shop_verification_photo_path text,
  add column if not exists shop_photo_captured_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='businesses_shop_verification_status_check') then
    alter table public.businesses add constraint businesses_shop_verification_status_check
      check (shop_verification_status in ('pending_verification','verified','rejected','location_change_verification_required'));
  end if;
  if not exists (select 1 from pg_constraint where conname='businesses_shop_latitude_range_check') then
    alter table public.businesses add constraint businesses_shop_latitude_range_check
      check (shop_latitude is null or shop_latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname='businesses_shop_longitude_range_check') then
    alter table public.businesses add constraint businesses_shop_longitude_range_check
      check (shop_longitude is null or shop_longitude between -180 and 180);
  end if;
  if not exists (select 1 from pg_constraint where conname='businesses_shop_location_accuracy_check') then
    alter table public.businesses add constraint businesses_shop_location_accuracy_check
      check (shop_location_accuracy_m is null or shop_location_accuracy_m between 0 and 50);
  end if;
end $$;

create table if not exists public.shop_verification_submissions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision not null check (accuracy_m between 0 and 50),
  photo_path text not null,
  captured_at timestamptz not null,
  submitted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_notes text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz
);
create index if not exists shop_verification_submissions_business_created_idx on public.shop_verification_submissions(business_id,submitted_at desc);
create index if not exists shop_verification_submissions_owner_created_idx on public.shop_verification_submissions(owner_id,submitted_at desc);
alter table public.shop_verification_submissions enable row level security;
revoke all on public.shop_verification_submissions from anon,authenticated;
grant select on public.shop_verification_submissions to authenticated;
drop policy if exists shop_verification_owner_read on public.shop_verification_submissions;
create policy shop_verification_owner_read on public.shop_verification_submissions for select to authenticated using (owner_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('shop-verification-private','shop-verification-private',false,5242880,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg'];

create or replace function public.review_shop_verification(
  submission_id_input uuid, decision_input text, notes_input text, reviewer_id_input uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare submission_row public.shop_verification_submissions%rowtype;
begin
  if decision_input not in ('approved','rejected') then raise exception 'Unsupported decision'; end if;
  select * into submission_row from public.shop_verification_submissions where id=submission_id_input for update;
  if not found then raise exception 'Submission not found'; end if;
  if submission_row.status<>'pending' then raise exception 'Submission already reviewed'; end if;
  update public.shop_verification_submissions set status=decision_input,review_notes=left(coalesce(notes_input,''),1000),
    reviewed_by=reviewer_id_input,reviewed_at=now() where id=submission_row.id;
  if decision_input='approved' then
    update public.businesses set shop_latitude=submission_row.latitude,shop_longitude=submission_row.longitude,
      shop_location_accuracy_m=submission_row.accuracy_m,shop_verification_status='verified',shop_verified_at=now(),
      shop_verification_photo_path=submission_row.photo_path,shop_photo_captured_at=submission_row.captured_at
    where id=submission_row.business_id and owner_id=submission_row.owner_id;
    if not found then raise exception 'Business owner mismatch'; end if;
  else
    update public.businesses set shop_verification_status='rejected',shop_verified_at=null
      where id=submission_row.business_id and owner_id=submission_row.owner_id;
  end if;
  return jsonb_build_object('reviewed',true,'status',decision_input,'business_id',submission_row.business_id);
end $$;
revoke all on function public.review_shop_verification(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.review_shop_verification(uuid,text,text,uuid) to service_role;
