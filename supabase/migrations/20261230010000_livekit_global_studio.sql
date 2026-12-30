alter table public.live_tv_streams
  add column if not exists livekit_room_name text,
  add column if not exists livekit_ingress_id text,
  add column if not exists livekit_source_type text,
  add column if not exists livekit_started_by uuid references auth.users(id) on delete set null,
  add column if not exists livekit_started_at timestamptz,
  add column if not exists livekit_ended_at timestamptz;

alter table public.live_tv_comments
  add column if not exists parent_id uuid references public.live_tv_comments(id) on delete cascade;

create index if not exists live_tv_comments_business_parent_created_idx
  on public.live_tv_comments (business_id, parent_id, created_at desc);

drop policy if exists "Viewers can post live TV comments as themselves" on public.live_tv_comments;
create policy "Viewers can post live TV comments as themselves"
on public.live_tv_comments for insert to authenticated
with check (
  auth.uid() = user_id
  and char_length(btrim(message)) between 1 and 1000
  and (
    parent_id is null
    or exists (
      select 1 from public.live_tv_comments parent
      where parent.id = parent_id
        and parent.business_id = live_tv_comments.business_id
        and parent.parent_id is null
    )
  )
);
