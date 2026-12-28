revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
revoke all on private.restream_oauth_states from public, anon, authenticated;
grant all on private.restream_oauth_states to service_role;
revoke all on private.restream_connections from public, anon, authenticated;
grant all on private.restream_connections to service_role;
