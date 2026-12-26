-- Restrict profile writes to editable business settings only.
-- Applied to Supabase project ipvekmnvirusefowaavq on 2026-12-26.

revoke insert, update on table public.business_profiles from authenticated;

grant insert (
  business_id,
  industry,
  description,
  country_code,
  currency_code,
  timezone,
  preferred_language,
  ai_approval_mode
) on public.business_profiles to authenticated;

grant update (
  industry,
  description,
  country_code,
  currency_code,
  timezone,
  preferred_language,
  ai_approval_mode
) on public.business_profiles to authenticated;
