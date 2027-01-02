create or replace function public.find_business_by_verified_phone(phone_input text)
returns table (
  business_id uuid,
  business_name text,
  profile_image_url text
)
language sql
security definer
set search_path = ''
as $$
  select b.id, b.name, b.profile_image_url
  from auth.users u
  join public.businesses b on b.owner_id = u.id
  where u.phone = regexp_replace(trim(coalesce(phone_input, '')), '[^0-9+]', '', 'g')
    and u.phone_confirmed_at is not null
  order by b.created_at asc
  limit 1;
$$;

revoke all on function public.find_business_by_verified_phone(text) from public, anon, authenticated;
grant execute on function public.find_business_by_verified_phone(text) to service_role;
