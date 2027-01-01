-- Customer-facing shop map coordinates are intentionally separate from GPS verification coordinates.
alter table public.business_profiles
  add column if not exists map_latitude double precision,
  add column if not exists map_longitude double precision;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='business_profiles_map_latitude_range_check') then
    alter table public.business_profiles add constraint business_profiles_map_latitude_range_check
      check (map_latitude is null or map_latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname='business_profiles_map_longitude_range_check') then
    alter table public.business_profiles add constraint business_profiles_map_longitude_range_check
      check (map_longitude is null or map_longitude between -180 and 180);
  end if;
  if not exists (select 1 from pg_constraint where conname='business_profiles_map_coordinates_pair_check') then
    alter table public.business_profiles add constraint business_profiles_map_coordinates_pair_check
      check ((map_latitude is null and map_longitude is null) or (map_latitude is not null and map_longitude is not null));
  end if;
end $$;

drop function if exists public.get_customer_shop(uuid);
create function public.get_customer_shop(business_id_input uuid)
returns table(
  business_id uuid,
  business_name text,
  business_type text,
  store_description text,
  address text,
  city text,
  country text,
  phone text,
  profile_image_url text,
  currency_code text,
  map_latitude double precision,
  map_longitude double precision,
  products jsonb
)
language sql
stable
security definer
set search_path to ''
as $function$
  select b.id,b.name,b.business_type,bp.store_description,bp.address,bp.city,b.country,
         bp.phone,b.profile_image_url,coalesce(bp.currency_code,'XOF'),
         bp.map_latitude,bp.map_longitude,
         coalesce((
           select jsonb_agg(jsonb_build_object(
             'id',p.id,'name',p.name,'description',p.description,'price',p.price,
             'currency_code',p.currency_code,'image_url',p.image_url,'image_urls',p.image_urls
           ) order by p.created_at desc)
           from public.business_products p
           where p.business_id=b.id and p.is_active=true
         ),'[]'::jsonb)
  from public.businesses b
  left join public.business_profiles bp on bp.business_id=b.id
  where b.id=business_id_input
    and (bp.business_id is null or bp.store_enabled=true)
    and exists(select 1 from public.business_products p where p.business_id=b.id and p.is_active=true)
  limit 1;
$function$;
revoke all on function public.get_customer_shop(uuid) from public;
grant execute on function public.get_customer_shop(uuid) to anon, authenticated, service_role;
