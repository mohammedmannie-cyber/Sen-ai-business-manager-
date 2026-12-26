-- Restrict workspace writes to the fields the dashboard is allowed to change.
-- IDs, ownership, and timestamps are generated/managed by the database.
revoke insert, update on table public.businesses from authenticated;
grant insert (name, slug, owner_id) on public.businesses to authenticated;
grant update (name, slug, updated_at) on public.businesses to authenticated;
