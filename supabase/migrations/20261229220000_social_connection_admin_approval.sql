create table if not exists public.social_connection_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  provider text not null check (provider in ('linkedin','whatsapp','instagram','facebook','telegram','google','outlook','imap')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','connected','failed','revoked')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_note text,
  unipile_account_id text unique,
  account_name text,
  provider_user_id text,
  auth_state text unique,
  auth_link_expires_at timestamptz,
  connected_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists social_connection_requests_owner_business_idx
  on public.social_connection_requests(owner_id, business_id, requested_at desc);
create index if not exists social_connection_requests_status_idx
  on public.social_connection_requests(status, requested_at desc);
alter table public.social_connection_requests enable row level security;
drop policy if exists "Business owners read their social connection requests" on public.social_connection_requests;
create policy "Business owners read their social connection requests"
  on public.social_connection_requests for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists "Business owners request social connections" on public.social_connection_requests;
create policy "Business owners request social connections"
  on public.social_connection_requests for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))
    and status = 'pending' and reviewed_at is null and reviewed_by is null and unipile_account_id is null
  );
drop policy if exists "Admins review social connection requests" on public.social_connection_requests;
create policy "Admins review social connection requests"
  on public.social_connection_requests for select to authenticated
  using (
    lower(coalesce((auth.jwt() ->> 'email'), '')) = 'info@nexoranews.world'
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
  );
