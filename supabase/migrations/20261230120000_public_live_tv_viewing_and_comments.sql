revoke all on table public.live_tv_streams from anon;
grant select (business_id, title, is_live) on table public.live_tv_streams to anon;

drop policy if exists "Public viewers can read live stream rows" on public.live_tv_streams;
create policy "Public viewers can read live stream rows"
on public.live_tv_streams for select
to anon, authenticated
using (is_live = true);

create or replace view public.live_tv_public_streams
with (security_invoker = true)
as
select business_id, title, is_live
from public.live_tv_streams
where is_live = true;

grant select on public.live_tv_public_streams to anon, authenticated;

revoke all on table public.live_tv_comments from anon;
grant select on table public.live_tv_comments to anon;

drop policy if exists "Signed-in viewers can read live TV comments" on public.live_tv_comments;
drop policy if exists "Public viewers can read comments on live broadcasts" on public.live_tv_comments;
create policy "Public viewers can read comments on live broadcasts"
on public.live_tv_comments for select
to anon, authenticated
using (
  exists (
    select 1
    from public.live_tv_streams stream
    where stream.business_id = live_tv_comments.business_id
      and stream.is_live = true
  )
);

drop policy if exists "Viewers can post live TV comments as themselves" on public.live_tv_comments;
drop policy if exists "Signed-in viewers can post live TV comments as themselves" on public.live_tv_comments;
create policy "Signed-in viewers can post live TV comments as themselves"
on public.live_tv_comments for insert
to authenticated
with check (
  auth.uid() = user_id
  and char_length(btrim(message)) between 1 and 1000
  and exists (
    select 1
    from public.live_tv_streams stream
    where stream.business_id = live_tv_comments.business_id
      and stream.is_live = true
  )
  and (
    parent_id is null
    or exists (
      select 1 from public.live_tv_comments parent
      where parent.id = live_tv_comments.parent_id
        and parent.business_id = live_tv_comments.business_id
        and parent.parent_id is null
    )
  )
);