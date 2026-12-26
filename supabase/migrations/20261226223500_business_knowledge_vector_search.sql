-- Supabase-native semantic business knowledge using pgvector.
-- Applied to Supabase project ipvekmnvirusefowaavq on 2026-12-26.

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.business_knowledge (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  content text not null check (char_length(trim(content)) between 2 and 5000),
  source_type text not null default 'owner_note'
    check (source_type in ('owner_note', 'product', 'service', 'policy', 'faq')),
  embedding extensions.vector(384),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index business_knowledge_business_id_idx on public.business_knowledge(business_id);
create index business_knowledge_embedding_idx on public.business_knowledge
using hnsw (embedding vector_cosine_ops);

alter table public.business_knowledge enable row level security;

create policy "Business members can read verified knowledge"
on public.business_knowledge for select
to authenticated
using ((select private.is_business_member(business_id)));

create policy "Business owners can add knowledge"
on public.business_knowledge for insert
to authenticated
with check (
  (select private.is_business_owner(business_id))
  and (select auth.uid()) = created_by
);

create policy "Business owners can update knowledge"
on public.business_knowledge for update
to authenticated
using ((select private.is_business_owner(business_id)))
with check ((select private.is_business_owner(business_id)));

create policy "Business owners can delete knowledge"
on public.business_knowledge for delete
to authenticated
using ((select private.is_business_owner(business_id)));

revoke all on public.business_knowledge from public, anon, authenticated;
grant select, delete on public.business_knowledge to authenticated;
grant insert (business_id, title, content, source_type, embedding, created_by)
on public.business_knowledge to authenticated;
grant update (title, content, source_type, embedding)
on public.business_knowledge to authenticated;

create or replace function public.match_business_knowledge(
  target_business_id uuid,
  query_embedding extensions.vector(384),
  match_count int default 5
)
returns table (
  id uuid,
  title text,
  content text,
  source_type text,
  similarity real
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    bk.id,
    bk.title,
    bk.content,
    bk.source_type,
    (1 - (bk.embedding operator(extensions.<=>) query_embedding))::real as similarity
  from public.business_knowledge bk
  where bk.business_id = target_business_id
    and bk.embedding is not null
  order by bk.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(coalesce(match_count, 5), 1), 10);
$$;

revoke all on function public.match_business_knowledge(uuid, extensions.vector, int) from public, anon;
grant execute on function public.match_business_knowledge(uuid, extensions.vector, int) to authenticated;

create or replace function private.set_business_knowledge_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_business_knowledge_updated_at() from public, anon, authenticated;

create trigger set_business_knowledge_updated_at
before update on public.business_knowledge
for each row execute function private.set_business_knowledge_updated_at();
