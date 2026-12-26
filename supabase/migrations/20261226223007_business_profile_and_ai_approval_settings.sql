-- Business profile and owner-controlled AI approval settings.
-- Applied to Supabase project ipvekmnvirusefowaavq on 2026-12-26.

create table public.business_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  industry text not null default '' check (char_length(industry) <= 80),
  description text not null default '' check (char_length(description) <= 1200),
  country_code text not null default 'SN' check (country_code ~ '^[A-Z]{2}$'),
  currency_code text not null default 'XOF' check (currency_code ~ '^[A-Z]{3}$'),
  timezone text not null default 'Africa/Dakar' check (char_length(timezone) between 1 and 80),
  preferred_language text not null default 'fr' check (preferred_language in ('fr', 'en', 'wo', 'ar')),
  ai_approval_mode text not null default 'draft_for_approval'
    check (ai_approval_mode in ('manual_only', 'draft_for_approval', 'auto_approved_actions')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.business_profiles enable row level security;

create policy "Business members can view their business profile"
on public.business_profiles for select
to authenticated
using ((select private.is_business_member(business_id)));

create policy "Business owners can create their business profile"
on public.business_profiles for insert
to authenticated
with check ((select private.is_business_owner(business_id)));

create policy "Business owners can update their business profile"
on public.business_profiles for update
to authenticated
using ((select private.is_business_owner(business_id)))
with check ((select private.is_business_owner(business_id)));

revoke all on public.business_profiles from public, anon, authenticated;
grant select, insert, update on public.business_profiles to authenticated;

create or replace function private.set_business_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_business_profile_updated_at() from public, anon, authenticated;

create trigger set_business_profile_updated_at
before update on public.business_profiles
for each row execute function private.set_business_profile_updated_at();
