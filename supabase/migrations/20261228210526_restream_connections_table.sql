create table if not exists private.restream_connections (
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
alter table private.restream_connections enable row level security;
