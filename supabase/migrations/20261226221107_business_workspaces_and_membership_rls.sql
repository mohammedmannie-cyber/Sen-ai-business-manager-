-- SEN AI Business Manager: secure business workspaces and membership.
-- Applied to Supabase project ipvekmnvirusefowaavq on 2026-12-26.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  slug text unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'admin', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index business_members_user_id_idx on public.business_members(user_id);
create index businesses_owner_id_idx on public.businesses(owner_id);

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;

create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_business_owner(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = target_business_id
      and b.owner_id = (select auth.uid())
  );
$$;

revoke all on function private.is_business_member(uuid) from public, anon;
revoke all on function private.is_business_owner(uuid) from public, anon;
grant execute on function private.is_business_member(uuid) to authenticated;
grant execute on function private.is_business_owner(uuid) to authenticated;

create policy "Members can view their businesses"
on public.businesses for select
to authenticated
using ((select private.is_business_member(id)));

create policy "Authenticated users can create a business they own"
on public.businesses for insert
to authenticated
with check ((select auth.uid()) = owner_id);

create policy "Owners can update their businesses"
on public.businesses for update
to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

create policy "Owners can delete their businesses"
on public.businesses for delete
to authenticated
using ((select auth.uid()) = owner_id);

create policy "Members can view their membership"
on public.business_members for select
to authenticated
using ((select private.is_business_member(business_id)));

create or replace function private.add_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

revoke all on function private.add_business_owner_membership() from public, anon, authenticated;

create trigger on_business_created_add_owner
after insert on public.businesses
for each row execute function private.add_business_owner_membership();

-- Explicit grants are required for Data API access on newer Supabase projects.
grant select, insert, update, delete on public.businesses to authenticated;
grant select on public.business_members to authenticated;
