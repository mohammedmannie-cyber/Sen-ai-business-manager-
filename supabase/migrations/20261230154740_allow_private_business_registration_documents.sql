update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']::text[]
where id = 'identity-verification-private'
  and public = false;
