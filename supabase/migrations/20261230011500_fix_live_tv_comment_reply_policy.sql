drop policy if exists "Viewers can post live TV comments as themselves" on public.live_tv_comments;
create policy "Viewers can post live TV comments as themselves"
on public.live_tv_comments for insert to authenticated
with check (
  auth.uid() = user_id
  and char_length(btrim(message)) between 1 and 1000
  and (
    live_tv_comments.parent_id is null
    or exists (
      select 1 from public.live_tv_comments parent
      where parent.id = live_tv_comments.parent_id
        and parent.business_id = live_tv_comments.business_id
        and parent.parent_id is null
    )
  )
);
