-- SEN AI business-to-business messaging and private voice-call foundation.
-- Separate from customer-facing business_conversations/business_messages.
create or replace function public.sen_ai_is_business_member(p_business_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses b where b.id = p_business_id and b.owner_id = auth.uid())
  or exists (select 1 from public.business_inbox_members m where m.business_id = p_business_id and m.user_id = auth.uid());
$$;
revoke all on function public.sen_ai_is_business_member(uuid) from public;
grant execute on function public.sen_ai_is_business_member(uuid) to authenticated;

create table if not exists public.business_network_conversations (
  id uuid primary key default gen_random_uuid(),
  business_a_id uuid not null references public.businesses(id) on delete cascade,
  business_b_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint business_network_distinct_businesses check (business_a_id <> business_b_id),
  constraint business_network_canonical_order check (business_a_id < business_b_id),
  constraint business_network_pair_unique unique (business_a_id, business_b_id)
);
create index if not exists business_network_recent_idx on public.business_network_conversations (last_message_at desc);

create table if not exists public.business_network_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.business_network_conversations(id) on delete cascade,
  sender_business_id uuid not null references public.businesses(id) on delete restrict,
  sender_user_id uuid not null references auth.users(id) on delete restrict default auth.uid(),
  content text not null check (char_length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists business_network_messages_conversation_idx on public.business_network_messages (conversation_id, created_at);

create table if not exists public.business_network_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.business_network_conversations(id) on delete cascade,
  caller_business_id uuid not null references public.businesses(id) on delete restrict,
  callee_business_id uuid not null references public.businesses(id) on delete restrict,
  initiated_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  status text not null default 'ringing' check (status in ('ringing','accepted','declined','cancelled','ended','missed')),
  provider text not null default 'agora' check (provider = 'agora'),
  channel_name text not null unique,
  caller_uid bigint not null,
  callee_uid bigint,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  expires_at timestamptz not null default (now() + interval '45 seconds'),
  constraint business_network_call_distinct_businesses check (caller_business_id <> callee_business_id)
);
create index if not exists business_network_calls_recent_idx on public.business_network_calls (conversation_id, created_at desc);
create index if not exists business_network_calls_incoming_idx on public.business_network_calls (callee_business_id, status, created_at desc);

create or replace function public.sen_ai_reject_phone_number_in_network_message()
returns trigger language plpgsql set search_path = public as $$
begin
  if NEW.content ~* '(^|[^[:alnum:]])(\+?[0-9][0-9 .()/-]{6,}[0-9])([^[:alnum:]]|$)' then
    raise exception 'Phone numbers cannot be shared in SEN AI business chat. Use your business account code instead.' using errcode = '22023';
  end if;
  return NEW;
end;
$$;
drop trigger if exists business_network_messages_no_phone on public.business_network_messages;
create trigger business_network_messages_no_phone before insert or update of content on public.business_network_messages for each row execute function public.sen_ai_reject_phone_number_in_network_message();

alter table public.business_network_conversations enable row level security;
alter table public.business_network_messages enable row level security;
alter table public.business_network_calls enable row level security;

drop policy if exists "Business members read network conversations" on public.business_network_conversations;
create policy "Business members read network conversations" on public.business_network_conversations for select to authenticated using (public.sen_ai_is_business_member(business_a_id) or public.sen_ai_is_business_member(business_b_id));
drop policy if exists "Business members start network conversations" on public.business_network_conversations;
create policy "Business members start network conversations" on public.business_network_conversations for insert to authenticated with check (created_by = auth.uid() and (public.sen_ai_is_business_member(business_a_id) or public.sen_ai_is_business_member(business_b_id)));

drop policy if exists "Participants read network messages" on public.business_network_messages;
create policy "Participants read network messages" on public.business_network_messages for select to authenticated using (exists (select 1 from public.business_network_conversations c where c.id = conversation_id and (public.sen_ai_is_business_member(c.business_a_id) or public.sen_ai_is_business_member(c.business_b_id))));
drop policy if exists "Members send network messages as their business" on public.business_network_messages;
create policy "Members send network messages as their business" on public.business_network_messages for insert to authenticated with check (sender_user_id = auth.uid() and public.sen_ai_is_business_member(sender_business_id) and exists (select 1 from public.business_network_conversations c where c.id = conversation_id and (c.business_a_id = sender_business_id or c.business_b_id = sender_business_id) and (public.sen_ai_is_business_member(c.business_a_id) or public.sen_ai_is_business_member(c.business_b_id))));

drop policy if exists "Participants read network calls" on public.business_network_calls;
create policy "Participants read network calls" on public.business_network_calls for select to authenticated using (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id));
drop policy if exists "Business members start network calls" on public.business_network_calls;
create policy "Business members start network calls" on public.business_network_calls for insert to authenticated with check (initiated_by = auth.uid() and public.sen_ai_is_business_member(caller_business_id) and exists (select 1 from public.business_network_conversations c where c.id = conversation_id and ((c.business_a_id = caller_business_id and c.business_b_id = callee_business_id) or (c.business_b_id = caller_business_id and c.business_a_id = callee_business_id))));
drop policy if exists "Callee or caller updates network call status" on public.business_network_calls;
create policy "Callee or caller updates network call status" on public.business_network_calls for update to authenticated using (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id)) with check (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id));

create or replace function public.sen_ai_search_business_directory(p_query text)
returns table (id uuid, name text, account_code text, business_type text, profile_image_url text)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.account_code, b.business_type, b.profile_image_url
  from public.businesses b
  where auth.uid() is not null and length(btrim(coalesce(p_query, ''))) >= 2
    and (upper(b.account_code) = upper(btrim(p_query)) or b.id::text = btrim(p_query)
      or b.name ilike '%' || replace(replace(btrim(p_query), '%', '\\%'), '_', '\\_') || '%')
  order by case when upper(b.account_code) = upper(btrim(p_query)) then 0 when b.id::text = btrim(p_query) then 1 else 2 end, b.name
  limit 20;
$$;
revoke all on function public.sen_ai_search_business_directory(text) from public;
grant execute on function public.sen_ai_search_business_directory(text) to authenticated;
