create table if not exists private.restream_oauth_states (
 state_hash text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 business_id uuid not null references public.businesses(id) on delete cascade,
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
alter table private.restream_oauth_states enable row level security;
create index if not exists restream_oauth_states_expiry_idx on private.restream_oauth_states(expires_at);
