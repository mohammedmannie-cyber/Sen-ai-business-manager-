-- SEN AI Admin moderation and order-control foundation. No payment-provider refund is executed here.
create or replace function public.sen_ai_is_platform_admin()
returns boolean language sql stable security definer set search_path=public as $$
  select lower(coalesce(auth.jwt()->>'email',''))='info@nexoranews.world'
    or coalesce(auth.jwt()->'app_metadata'->>'role','')='admin';
$$;
revoke all on function public.sen_ai_is_platform_admin() from public;
grant execute on function public.sen_ai_is_platform_admin() to authenticated;

create table if not exists public.sen_ai_admin_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references auth.users(id) on delete restrict default auth.uid(),
  reported_user_id uuid references auth.users(id) on delete set null,
  related_conversation_id uuid references public.business_network_conversations(id) on delete set null,
  related_order_id uuid references public.business_orders(id) on delete set null,
  report_type text not null check (report_type in ('user','chat','order','business','live','other')),
  urgency text not null default 'normal' check (urgency in ('normal','urgent')),
  summary text not null check (char_length(btrim(summary)) between 5 and 2000),
  status text not null default 'open' check (status in ('open','investigating','resolved','dismissed')),
  owner_notice text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sen_ai_admin_reports_queue_idx on public.sen_ai_admin_reports(status,urgency,created_at desc);
alter table public.sen_ai_admin_reports enable row level security;
drop policy if exists "Users submit reports" on public.sen_ai_admin_reports;
create policy "Users submit reports" on public.sen_ai_admin_reports for insert to authenticated with check (reporter_user_id=auth.uid());
drop policy if exists "Reporters read own reports" on public.sen_ai_admin_reports;
create policy "Reporters read own reports" on public.sen_ai_admin_reports for select to authenticated using (reporter_user_id=auth.uid());
drop policy if exists "Platform admins read reports" on public.sen_ai_admin_reports;
create policy "Platform admins read reports" on public.sen_ai_admin_reports for select to authenticated using (public.sen_ai_is_platform_admin());

create table if not exists public.sen_ai_admin_chat_restrictions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.business_network_conversations(id) on delete cascade,
  is_blocked boolean not null default true,
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  case_report_id uuid references public.sen_ai_admin_reports(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  created_at timestamptz not null default now(),
  lifted_by uuid references auth.users(id) on delete set null,
  lifted_at timestamptz
);
create unique index if not exists sen_ai_one_active_chat_restriction on public.sen_ai_admin_chat_restrictions(conversation_id) where is_blocked=true;
alter table public.sen_ai_admin_chat_restrictions enable row level security;
drop policy if exists "Platform admins manage chat restrictions" on public.sen_ai_admin_chat_restrictions;
create policy "Platform admins manage chat restrictions" on public.sen_ai_admin_chat_restrictions for all to authenticated using (public.sen_ai_is_platform_admin()) with check (public.sen_ai_is_platform_admin());

create table if not exists public.sen_ai_buyer_notices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.business_orders(id) on delete cascade,
  buyer_user_id uuid references auth.users(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  notice_type text not null check (notice_type in ('order_blocked','refund_requested','refund_processed','order_rejected')),
  created_by uuid not null references auth.users(id) on delete restrict default auth.uid(),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.sen_ai_buyer_notices enable row level security;
drop policy if exists "Buyers read own notices" on public.sen_ai_buyer_notices;
create policy "Buyers read own notices" on public.sen_ai_buyer_notices for select to authenticated using (buyer_user_id=auth.uid());
drop policy if exists "Platform admins read notices" on public.sen_ai_buyer_notices;
create policy "Platform admins read notices" on public.sen_ai_buyer_notices for select to authenticated using (public.sen_ai_is_platform_admin());

create table if not exists public.sen_ai_admin_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id) on delete restrict default auth.uid(),
  action text not null,
  target_type text not null,
  target_id uuid,
  reason text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sen_ai_admin_audit_recent_idx on public.sen_ai_admin_audit_log(created_at desc);
alter table public.sen_ai_admin_audit_log enable row level security;
drop policy if exists "Platform admins read audit log" on public.sen_ai_admin_audit_log;
create policy "Platform admins read audit log" on public.sen_ai_admin_audit_log for select to authenticated using (public.sen_ai_is_platform_admin());

create or replace function public.sen_ai_admin_order_action(p_order_id uuid,p_action text,p_reason text,p_buyer_note text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_order public.business_orders%rowtype; v_notice_type text; v_status text;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<5 or char_length(btrim(coalesce(p_buyer_note,'')))<5 then raise exception 'A clear reason and buyer note are required' using errcode='22023'; end if;
 select * into v_order from public.business_orders where id=p_order_id for update;
 if not found then raise exception 'Order not found'; end if;
 if p_action='block_order' then v_status='blocked'; v_notice_type='order_blocked'; update public.business_orders set status='blocked',updated_at=now() where id=p_order_id;
 elsif p_action='request_refund' then v_status='refund_requested'; v_notice_type='refund_requested'; update public.business_orders set status='refund_requested',updated_at=now() where id=p_order_id;
 else raise exception 'Unsupported action'; end if;
 insert into public.sen_ai_buyer_notices(order_id,buyer_user_id,message,notice_type) values(p_order_id,v_order.customer_user_id,p_buyer_note,v_notice_type);
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details) values(p_action,'order',p_order_id,p_reason,jsonb_build_object('buyer_note',p_buyer_note,'state',v_status,'refund_provider_execution','not_connected'));
 return jsonb_build_object('ok',true,'order_status',v_status,'notice_created',true,'refund_provider_execution','not_connected');
end; $$;
revoke all on function public.sen_ai_admin_order_action(uuid,text,text,text) from public;
grant execute on function public.sen_ai_admin_order_action(uuid,text,text,text) to authenticated;

create or replace function public.sen_ai_admin_chat_action(p_conversation_id uuid,p_action text,p_reason text,p_report_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<5 then raise exception 'A reason is required' using errcode='22023'; end if;
 if not exists(select 1 from public.business_network_conversations where id=p_conversation_id) then raise exception 'Conversation not found'; end if;
 if p_action='block_chat' then
  insert into public.sen_ai_admin_chat_restrictions(conversation_id,is_blocked,reason,case_report_id,created_by) values(p_conversation_id,true,p_reason,p_report_id,auth.uid())
  on conflict (conversation_id) where is_blocked=true do update set reason=excluded.reason,case_report_id=excluded.case_report_id returning id into v_id;
 elsif p_action='unblock_chat' then
  update public.sen_ai_admin_chat_restrictions set is_blocked=false,lifted_by=auth.uid(),lifted_at=now() where conversation_id=p_conversation_id and is_blocked=true returning id into v_id;
 else raise exception 'Unsupported action'; end if;
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details) values(p_action,'conversation',p_conversation_id,p_reason,jsonb_build_object('report_id',p_report_id));
 return jsonb_build_object('ok',true,'action',p_action,'restriction_id',v_id);
end; $$;
revoke all on function public.sen_ai_admin_chat_action(uuid,text,text,uuid) from public;
grant execute on function public.sen_ai_admin_chat_action(uuid,text,text,uuid) to authenticated;

drop policy if exists "Participants read network messages" on public.business_network_messages;
create policy "Participants read network messages" on public.business_network_messages for select to authenticated using (
 exists(select 1 from public.business_network_conversations c where c.id=conversation_id and (public.sen_ai_is_business_member(c.business_a_id) or public.sen_ai_is_business_member(c.business_b_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=c.id and r.is_blocked=true)));
drop policy if exists "Members send network messages as their business" on public.business_network_messages;
create policy "Members send network messages as their business" on public.business_network_messages for insert to authenticated with check (
 sender_user_id=auth.uid() and public.sen_ai_is_business_member(sender_business_id)
 and exists(select 1 from public.business_network_conversations c where c.id=conversation_id and (c.business_a_id=sender_business_id or c.business_b_id=sender_business_id)
 and (public.sen_ai_is_business_member(c.business_a_id) or public.sen_ai_is_business_member(c.business_b_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=c.id and r.is_blocked=true)));
