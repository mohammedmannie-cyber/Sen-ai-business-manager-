drop policy if exists "Business owners can read private chat attachments" on storage.objects;
create policy "Business owners can read private chat attachments"
on storage.objects for select
to authenticated
using (
  bucket_id = 'business-chat-private'
  and exists (
    select 1
    from public.business_conversations c
    where c.id::text = (storage.foldername(name))[1]
      and c.owner_id = (select auth.uid())
  )
);
