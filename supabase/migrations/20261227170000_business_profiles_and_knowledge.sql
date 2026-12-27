create extension if not exists vector with schema extensions;

-- The workspace form currently creates businesses without an explicit type.
alter table public.businesses
  alter column business_type set default 'other';

create table if not exists public.business_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  industry text not null default '',
  description text not null default '',
  country_code text not null default 'SN' check (char_length(country_code) = 2),
  currency_code text not null default 'XOF' check (char_length(currency_code) = 3),
  timezone text not null default 'Africa/Dakar',
  preferred_language text not null default 'fr'
    check (preferred_language in ('fr', 'en', 'wo', 'ar')),
  ai_approval_mode text not null default 'draft_for_approval'
    check (ai_approval_mode in ('manual_only', 'draft_for_approval', 'auto_approved_actions')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.business_profiles enable row level security;
grant select, insert, update, delete on public.business_profiles to authenticated;

drop policy if exists "Owners manage their business profiles" on public.business_profiles;
create policy "Owners manage their business profiles"
on public.business_profiles for all to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_profiles.business_id
      and b.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.businesses b
    where b.id = business_profiles.business_id
      and b.owner_id = (select auth.uid())
  )
);

create table if not exists public.business_knowledge (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  content text not null check (char_length(content) between 2 and 5000),
  source_type text not null default 'owner_note'
    check (source_type in ('owner_note', 'product', 'service', 'policy', 'faq')),
  embedding extensions.vector(384) not null,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists business_knowledge_business_created_idx
  on public.business_knowledge (business_id, created_at desc);

alter table public.business_knowledge enable row level security;
grant select, insert, update, delete on public.business_knowledge to authenticated;

drop policy if exists "Owners manage their verified business knowledge" on public.business_knowledge;
create policy "Owners manage their verified business knowledge"
on public.business_knowledge for all to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_knowledge.business_id
      and b.owner_id = (select auth.uid())
  )
)
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.businesses b
    where b.id = business_knowledge.business_id
      and b.owner_id = (select auth.uid())
  )
);

create or replace function public.match_business_knowledge(
  target_business_id uuid,
  query_embedding extensions.vector(384),
  match_count integer default 5
)
returns table (
  id uuid,
  title text,
  content text,
  source_type text,
  similarity double precision
)
language sql
stable
set search_path = ''
as $$
  select
    bk.id,
    bk.title,
    bk.content,
    bk.source_type,
    1 - (bk.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.business_knowledge bk
  where bk.business_id = target_business_id
  order by bk.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(coalesce(match_count, 5), 10));
$$;

grant execute on function public.match_business_knowledge(uuid, extensions.vector, integer) to authenticated;
notify pgrst, 'reload schema';
