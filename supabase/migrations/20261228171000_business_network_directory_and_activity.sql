-- Extend safe directory lookup to conversation peers and maintain recent-message sorting.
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
create or replace function public.sen_ai_touch_business_network_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.business_network_conversations set last_message_at = NEW.created_at where id = NEW.conversation_id;
  return NEW;
end;
$$;
drop trigger if exists business_network_messages_touch_conversation on public.business_network_messages;
create trigger business_network_messages_touch_conversation after insert on public.business_network_messages
for each row execute function public.sen_ai_touch_business_network_conversation();
