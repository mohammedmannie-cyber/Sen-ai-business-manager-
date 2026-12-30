create table if not exists public.live_stream_destinations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  platform text not null check (platform in ('youtube','facebook','tiktok','twitch','custom')),
  display_name text not null check (char_length(display_name) between 1 and 80),
  rtmp_url text not null check (rtmp_url ~ '^rtmps?://'),
  stream_key text not null check (char_length(stream_key) between 1 and 512),
  enabled boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists live_stream_destinations_business_idx on public.live_stream_destinations(business_id);
alter table public.live_stream_destinations enable row level security;
revoke all on public.live_stream_destinations from anon, authenticated;
