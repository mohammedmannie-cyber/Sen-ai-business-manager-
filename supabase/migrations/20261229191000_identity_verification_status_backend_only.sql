-- Prevent client-side mutation of identity review decisions and document pointers.
create or replace function public.guard_identity_verification_fields()
returns trigger language plpgsql set search_path='' as $$
begin
 if coalesce(auth.role(),'') <> 'service_role' then
   if new.identity_verification_status is distinct from old.identity_verification_status
      or new.identity_verified_at is distinct from old.identity_verified_at
      or new.identity_verification_document_path is distinct from old.identity_verification_document_path then
     raise exception 'Identity verification status is controlled by the secure verification backend.';
   end if;
 end if;
 return new;
end $$;
drop trigger if exists enforce_identity_verification_backend_only on public.businesses;
create trigger enforce_identity_verification_backend_only
before update of identity_verification_status,identity_verified_at,identity_verification_document_path on public.businesses
for each row execute function public.guard_identity_verification_fields();
