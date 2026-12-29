-- SEN AI identity verification: evidence and certificates stay in private buckets.
-- Table intentionally has no client-facing RLS policies; all reads/writes go through
-- the authenticated Edge Function using the service role after explicit authorization.
alter table public.identity_verification_cases enable row level security;
revoke all on public.identity_verification_cases from anon, authenticated;
grant select, insert, update, delete on public.identity_verification_cases to service_role;

-- Keep the identity evidence and user certificate buckets private.
update storage.buckets
set public = false
where id in ('identity-verification-private', 'identity-verification-documents');

-- Service role only for storage object operations in these buckets.
drop policy if exists "identity evidence service role only" on storage.objects;
drop policy if exists "identity certificate service role only" on storage.objects;
