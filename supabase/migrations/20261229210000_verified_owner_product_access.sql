-- Enforce product write/read access only after identity verification approval.
-- The UI also gates product management, but RLS is the authoritative guard.
drop policy if exists "Owners manage products for own business" on public.business_products;
create policy "Verified owners manage products for own business"
on public.business_products
for all
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_products.business_id
      and b.owner_id = auth.uid()
      and b.identity_verification_status = 'verified'
  )
)
with check (
  exists (
    select 1 from public.businesses b
    where b.id = business_products.business_id
      and b.owner_id = auth.uid()
      and b.identity_verification_status = 'verified'
  )
);
