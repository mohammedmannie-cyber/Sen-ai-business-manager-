create table if not exists public.restream_oauth_states (
 state_hash text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 business_id uuid not null references public.businesses(id) on delete cascade,
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
alter table public.restream_oauth_states enable row level security;
revoke all on public.restream_oauth_states from public, anon, authenticated;
grant all on public.restream_oauth_states to service_role;
create index if not exists restream_oauth_states_expiry_idx on public.restream_oauth_states(expires_at);
create table if not exists public.restream_connections (
 business_id uuid primary key references public.businesses(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 access_token text not null,
 refresh_token text not null,
 access_token_expires_at timestamptz not null,
 refresh_token_expires_at timestamptz,
 granted_scopes text[] not null default '{}',
 connected_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.restream_connections enable row level security;
revoke all on public.restream_connections from public, anon, authenticated;
grant all on public.restream_connections to service_role;
