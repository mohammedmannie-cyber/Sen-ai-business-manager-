-- Restrict private business-chat evidence review to explicitly authorised investigators.
create table if not exists public.sen_ai_investigation_permissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  reason text not null check (char_length(btrim(reason)) >= 10)
);
alter table public.sen_ai_investigation_permissions enable row level security;
revoke all on public.sen_ai_investigation_permissions from anon, authenticated;

create or replace function public.sen_ai_is_primary_super_admin()
returns boolean language sql stable security definer set search_path=public as $$
 select lower(coalesce(auth.jwt()->>'email',''))='info@nexoranews.world';
$$;
revoke all on function public.sen_ai_is_primary_super_admin() from public, anon;
grant execute on function public.sen_ai_is_primary_super_admin() to authenticated;

create or replace function public.sen_ai_can_investigate_business_chat()
returns boolean language sql stable security definer set search_path=public as $$
 select public.sen_ai_is_primary_super_admin()
   or exists(select 1 from public.sen_ai_investigation_permissions p where p.user_id=auth.uid() and p.revoked_at is null);
$$;
revoke all on function public.sen_ai_can_investigate_business_chat() from public, anon;
grant execute on function public.sen_ai_can_investigate_business_chat() to authenticated;

create or replace function public.sen_ai_admin_investigator_list()
returns table(user_id uuid,email text,granted_at timestamptz,reason text)
language plpgsql security definer set search_path=public as $$
begin
 if not public.sen_ai_is_primary_super_admin() then raise exception 'Primary Super Admin access required' using errcode='42501'; end if;
 return query select p.user_id,u.email::text,p.granted_at,p.reason
 from public.sen_ai_investigation_permissions p join auth.users u on u.id=p.user_id
 where p.revoked_at is null order by p.granted_at desc;
end; $$;
revoke all on function public.sen_ai_admin_investigator_list() from public, anon;
grant execute on function public.sen_ai_admin_investigator_list() to authenticated;

create or replace function public.sen_ai_admin_set_investigator(p_user_id uuid,p_enabled boolean,p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
 if not public.sen_ai_is_primary_super_admin() then raise exception 'Only the Primary Super Admin can grant investigation access' using errcode='42501'; end if;
 if p_user_id is null or p_user_id=auth.uid() then raise exception 'Choose another user account' using errcode='22023'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<10 then raise exception 'Enter a reason of at least 10 characters' using errcode='22023'; end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'User account not found' using errcode='P0002'; end if;
 if p_enabled then
  insert into public.sen_ai_investigation_permissions(user_id,granted_by,reason,revoked_at)
  values(p_user_id,auth.uid(),btrim(p_reason),null)
  on conflict(user_id) do update set granted_by=excluded.granted_by,granted_at=now(),reason=excluded.reason,revoked_at=null;
  insert into public.sen_ai_admin_audit_log(actor_user_id,action,target_type,target_id,reason,details)
  values(auth.uid(),'grant_chat_investigation_access','user',p_user_id,btrim(p_reason),'{}'::jsonb);
 else
  update public.sen_ai_investigation_permissions set revoked_at=now(),reason=btrim(p_reason)
  where user_id=p_user_id and revoked_at is null;
  insert into public.sen_ai_admin_audit_log(actor_user_id,action,target_type,target_id,reason,details)
  values(auth.uid(),'revoke_chat_investigation_access','user',p_user_id,btrim(p_reason),'{}'::jsonb);
 end if;
 return jsonb_build_object('ok',true,'enabled',p_enabled);
end; $$;
revoke all on function public.sen_ai_admin_set_investigator(uuid,boolean,text) from public, anon;
grant execute on function public.sen_ai_admin_set_investigator(uuid,boolean,text) to authenticated;

create or replace function public.sen_ai_admin_conversation_detail(p_conversation_id uuid,p_report_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_a public.businesses%rowtype; v_b public.businesses%rowtype; v_c public.business_network_conversations%rowtype; v_messages jsonb;
begin
 if not public.sen_ai_can_investigate_business_chat() then raise exception 'Private chat investigation permission required' using errcode='42501'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<10 then raise exception 'Enter the investigation reason and any legal request reference (at least 10 characters)' using errcode='22023'; end if;
 if not exists(select 1 from public.sen_ai_admin_reports r where r.id=p_report_id and r.related_conversation_id=p_conversation_id) then
  raise exception 'A matching report case is required for this conversation' using errcode='42501';
 end if;
 select * into v_c from public.business_network_conversations where id=p_conversation_id;
 if not found then raise exception 'Conversation not found'; end if;
 select * into v_a from public.businesses where id=v_c.business_a_id;
 select * into v_b from public.businesses where id=v_c.business_b_id;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'sender_business_id',m.sender_business_id,'sender_user_id',m.sender_user_id,'content',m.content,'created_at',m.created_at) order by m.created_at),'[]'::jsonb)
 into v_messages from (select * from public.business_network_messages where conversation_id=p_conversation_id order by created_at desc limit 300) m;
 insert into public.sen_ai_admin_audit_log(actor_user_id,action,target_type,target_id,reason,details)
 values(auth.uid(),'view_business_chat_evidence','conversation',p_conversation_id,btrim(p_reason),jsonb_build_object('report_id',p_report_id,'message_count',jsonb_array_length(v_messages)));
 return jsonb_build_object('conversation_id',p_conversation_id,'businesses',jsonb_build_array(
  jsonb_build_object('id',v_a.id,'name',v_a.name,'owner_id',v_a.owner_id,'account_code',v_a.account_code),
  jsonb_build_object('id',v_b.id,'name',v_b.name,'owner_id',v_b.owner_id,'account_code',v_b.account_code)
 ),'messages',v_messages);
end; $$;
revoke all on function public.sen_ai_admin_conversation_detail(uuid) from public, anon, authenticated;
revoke all on function public.sen_ai_admin_conversation_detail(uuid,uuid,text) from public, anon;
grant execute on function public.sen_ai_admin_conversation_detail(uuid,uuid,text) to authenticated;
