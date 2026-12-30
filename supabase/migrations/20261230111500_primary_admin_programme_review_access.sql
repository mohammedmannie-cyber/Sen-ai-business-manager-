-- Match the existing SEN AI primary-admin identity check used by the dashboard.
drop policy if exists "Admin staff manage programmes" on public.upcoming_programmes;
create policy "Admin staff manage programmes"
  on public.upcoming_programmes
  for all
  to authenticated
  using (
    ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'staff'))
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'info@nexoranews.world'
  )
  with check (
    ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'staff'))
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'info@nexoranews.world'
  );
