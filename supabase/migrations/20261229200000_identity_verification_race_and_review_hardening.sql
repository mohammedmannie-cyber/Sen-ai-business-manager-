-- Harden identity verification against duplicate submissions and concurrent reviews.
create unique index if not exists identity_verification_one_pending_per_business
  on public.identity_verification_cases(business_id)
  where status = 'pending';

create or replace function public.finalize_identity_verification_review(
  p_case_id uuid,
  p_decision text,
  p_reviewer_id uuid,
  p_reviewer_notes text,
  p_reviewed_at timestamptz,
  p_document_path text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_owner_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the secure verification backend may finalize reviews.';
  end if;
  if p_decision not in ('verified', 'rejected') then
    raise exception 'Invalid verification decision.';
  end if;

  update public.identity_verification_cases
    set status = p_decision,
        reviewer_id = p_reviewer_id,
        reviewer_notes = p_reviewer_notes,
        reviewed_at = p_reviewed_at,
        verification_document_path = p_document_path
    where id = p_case_id and status = 'pending'
    returning business_id, owner_id into v_business_id, v_owner_id;

  if v_business_id is null then
    raise exception 'Case is no longer pending or does not exist.';
  end if;

  update public.businesses
    set identity_verification_status = p_decision,
        identity_verified_at = case when p_decision = 'verified' then p_reviewed_at else null end,
        identity_verification_document_path = p_document_path
    where id = v_business_id and owner_id = v_owner_id;

  if not found then
    raise exception 'Shop ownership/status update failed.';
  end if;
  return true;
end;
$$;

revoke all on function public.finalize_identity_verification_review(uuid,text,uuid,text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.finalize_identity_verification_review(uuid,text,uuid,text,timestamptz,text) to service_role;

-- Keep private evidence object limits aligned with the bounded request payload.
update storage.buckets
  set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg']
  where id = 'identity-verification-private';
