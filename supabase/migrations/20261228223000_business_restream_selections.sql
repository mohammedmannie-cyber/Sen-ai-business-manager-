create table if not exists public.business_restream_selections (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  channel_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.business_restream_selections enable row level security;
revoke all on public.business_restream_selections from public, anon, authenticated;
grant all on public.business_restream_selections to service_role;
