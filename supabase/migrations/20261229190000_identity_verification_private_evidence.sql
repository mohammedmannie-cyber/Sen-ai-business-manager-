-- Identity verification evidence is private and service-role mediated.
alter table public.businesses
  add column if not exists identity_verification_status text not null default 'not_started',
  add column if not exists identity_verified_at timestamptz,
  add column if not exists identity_verification_document_path text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='businesses_identity_verification_status_check') then
    alter table public.businesses add constraint businesses_identity_verification_status_check
      check (identity_verification_status in ('not_started','pending','verified','rejected'));
  end if;
end $$;

create table if not exists public.identity_verification_cases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  id_front_path text not null,
  id_back_path text not null,
  selfie_path text not null,
  account_code text not null,
  shop_name_snapshot text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  reviewer_id uuid references auth.users(id),
  reviewer_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  verification_document_path text
);
create index if not exists identity_verification_cases_queue_idx on public.identity_verification_cases(status,submitted_at);
alter table public.identity_verification_cases enable row level security;
revoke all on public.identity_verification_cases from anon,authenticated;
grant select on public.identity_verification_cases to authenticated;
drop policy if exists identity_verification_owner_select on public.identity_verification_cases;
create policy identity_verification_owner_select on public.identity_verification_cases for select to authenticated using (owner_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('identity-verification-private','identity-verification-private',false,5242880,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg'];

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('identity-verification-documents','identity-verification-documents',false,1048576,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=1048576,allowed_mime_types=array['application/pdf'];

-- No direct object access policies are created: uploads and access are service-role only.
