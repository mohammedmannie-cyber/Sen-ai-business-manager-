-- Lock shop profile images to the server-validated camera capture endpoint.
-- Product gallery uploads remain enabled only under product-* object names.
drop policy if exists "sen-ai-shop-images owner upload" on storage.objects;
create policy "sen-ai-shop-images owner upload" on storage.objects
for insert to authenticated with check (
  bucket_id='sen-ai-shop-images'
  and split_part(name,'/',2) like 'product-%'
  and split_part(name,'/',1)::uuid in (select id from public.businesses where owner_id=(select auth.uid()))
);

create or replace function public.prevent_direct_shop_profile_photo_update()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.profile_image_url is distinct from old.profile_image_url
     and coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Shop profile photo must be captured with the in-app camera and validated by the server.';
  end if;
  return new;
end $$;
drop trigger if exists enforce_camera_shop_profile_photo on public.businesses;
create trigger enforce_camera_shop_profile_photo
before update of profile_image_url on public.businesses
for each row execute function public.prevent_direct_shop_profile_photo_update();
