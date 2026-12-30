create table if not exists public.live_stream_broadcasts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 livekit_room_name text not null,
 egress_id text not null,
 destination_ids uuid[] not null,
 status text not null default 'starting' check(status in ('starting','live','ended','failed')),
 started_by uuid not null references auth.users(id),
 started_at timestamptz not null default now(),
 ended_at timestamptz
);
alter table public.live_stream_broadcasts enable row level security;
revoke all on public.live_stream_broadcasts from anon, authenticated;
