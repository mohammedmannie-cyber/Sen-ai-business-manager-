-- Prevent authenticated business owners from changing verification outcomes or evidence pointers directly.
-- Verification state may only be changed by the trusted service-role Edge Functions.
create or replace function public.prevent_direct_verification_state_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.identity_verification_status is distinct from 'not_started'
       or new.identity_verified_at is not null
       or new.identity_verification_document_path is not null
       or new.shop_verification_status is distinct from 'pending_verification'
       or new.shop_latitude is not null
       or new.shop_longitude is not null
       or new.shop_location_accuracy_m is not null
       or new.shop_verified_at is not null
       or new.shop_verification_photo_path is not null
       or new.shop_photo_captured_at is not null then
      raise exception 'Verification status and evidence can only be set by the SEN AI verification service.';
    end if;
    return new;
  end if;

  if new.identity_verification_status is distinct from old.identity_verification_status
     or new.identity_verified_at is distinct from old.identity_verified_at
     or new.identity_verification_document_path is distinct from old.identity_verification_document_path
     or new.shop_verification_status is distinct from old.shop_verification_status
     or new.shop_latitude is distinct from old.shop_latitude
     or new.shop_longitude is distinct from old.shop_longitude
     or new.shop_location_accuracy_m is distinct from old.shop_location_accuracy_m
     or new.shop_verified_at is distinct from old.shop_verified_at
     or new.shop_verification_photo_path is distinct from old.shop_verification_photo_path
     or new.shop_photo_captured_at is distinct from old.shop_photo_captured_at then
    raise exception 'Verification status and evidence can only be changed by the SEN AI verification service.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_direct_verification_state_change() from public, anon, authenticated;

drop trigger if exists protect_business_verification_state on public.businesses;
create trigger protect_business_verification_state
before insert or update on public.businesses
for each row execute function public.prevent_direct_verification_state_change();
