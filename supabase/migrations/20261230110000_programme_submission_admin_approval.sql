-- Business owners may submit upcoming programmes, but only admins/staff can publish them.
alter table public.upcoming_programmes
  alter column status set default 'pending_review';

alter table public.upcoming_programmes
  add constraint upcoming_programmes_status_allowed
  check (status in ('draft', 'pending_review', 'published', 'rejected', 'cancelled'));

drop policy if exists "Business owners view their programme submissions" on public.upcoming_programmes;
create policy "Business owners view their programme submissions"
  on public.upcoming_programmes
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.businesses b
      where b.id = upcoming_programmes.business_id
        and b.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Business owners submit programmes for review" on public.upcoming_programmes;
create policy "Business owners submit programmes for review"
  on public.upcoming_programmes
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'pending_review'
    and exists (
      select 1
      from public.businesses b
      where b.id = upcoming_programmes.business_id
        and b.owner_id = (select auth.uid())
    )
  );
