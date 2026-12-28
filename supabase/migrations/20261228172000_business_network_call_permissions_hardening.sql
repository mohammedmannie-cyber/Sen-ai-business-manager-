-- Restrict helper execution and validate business call state transitions.
create or replace function public.sen_ai_is_business_member(p_business_id uuid)
returns boolean language sql stable security invoker set search_path = public as $$
  select exists (select 1 from public.businesses b where b.id = p_business_id and b.owner_id = auth.uid())
  or exists (select 1 from public.business_inbox_members m where m.business_id = p_business_id and m.user_id = auth.uid());
$$;
revoke all on function public.sen_ai_is_business_member(uuid) from public;
revoke all on function public.sen_ai_is_business_member(uuid) from anon;
grant execute on function public.sen_ai_is_business_member(uuid) to authenticated;
revoke all on function public.sen_ai_touch_business_network_conversation() from public;
revoke all on function public.sen_ai_touch_business_network_conversation() from anon;
revoke all on function public.sen_ai_touch_business_network_conversation() from authenticated;
create or replace function public.sen_ai_validate_network_call_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.conversation_id <> OLD.conversation_id or NEW.caller_business_id <> OLD.caller_business_id
    or NEW.callee_business_id <> OLD.callee_business_id or NEW.initiated_by <> OLD.initiated_by
    or NEW.channel_name <> OLD.channel_name or NEW.caller_uid <> OLD.caller_uid
    or NEW.created_at <> OLD.created_at or NEW.expires_at <> OLD.expires_at or NEW.provider <> OLD.provider then
    raise exception 'Call participants and channel details cannot be changed.' using errcode = '42501';
  end if;
  if OLD.status <> 'ringing' then raise exception 'This call invitation is no longer active.' using errcode = '22023'; end if;
  if NEW.status in ('accepted','declined') then
    if not public.sen_ai_is_business_member(OLD.callee_business_id) then raise exception 'Only the receiving business can accept or decline this call.' using errcode = '42501'; end if;
  elsif NEW.status = 'cancelled' then
    if not public.sen_ai_is_business_member(OLD.caller_business_id) then raise exception 'Only the calling business can cancel this call.' using errcode = '42501'; end if;
  else raise exception 'Unsupported call status change.' using errcode = '22023';
  end if;
  return NEW;
end;
$$;
revoke all on function public.sen_ai_validate_network_call_update() from public;
revoke all on function public.sen_ai_validate_network_call_update() from anon;
revoke all on function public.sen_ai_validate_network_call_update() from authenticated;
drop trigger if exists business_network_calls_validate_update on public.business_network_calls;
create trigger business_network_calls_validate_update before update on public.business_network_calls
for each row execute function public.sen_ai_validate_network_call_update();
