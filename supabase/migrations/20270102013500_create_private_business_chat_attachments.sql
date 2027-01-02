insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-chat-private',
  'business-chat-private',
  false,
  8388608,
  array['image/jpeg','image/png','image/webp','application/pdf','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = excluded.allowed_mime_types;
