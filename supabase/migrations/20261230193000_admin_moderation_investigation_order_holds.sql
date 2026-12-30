
alter table public.business_orders drop constraint if exists business_orders_status_check;
alter table public.business_orders add constraint business_orders_status_check
 check (status = any (array['pending','confirmed','preparing','ready','completed','cancelled','blocked','refund_requested','on_hold']));

create or replace function public.sen_ai_admin_conversation_detail(p_conversation_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_a public.businesses%rowtype; v_b public.businesses%rowtype; v_c public.business_network_conversations%rowtype; v_messages jsonb;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 select * into v_c from public.business_network_conversations where id=p_conversation_id;
 if not found then raise exception 'Conversation not found'; end if;
 select * into v_a from public.businesses where id=v_c.business_a_id;
 select * into v_b from public.businesses where id=v_c.business_b_id;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'sender_business_id',m.sender_business_id,'sender_user_id',m.sender_user_id,'content',m.content,'created_at',m.created_at) order by m.created_at),'[]'::jsonb)
 into v_messages from (select * from public.business_network_messages where conversation_id=p_conversation_id order by created_at desc limit 100) m;
 return jsonb_build_object('conversation_id',p_conversation_id,'businesses',jsonb_build_array(
  jsonb_build_object('id',v_a.id,'name',v_a.name,'owner_id',v_a.owner_id,'account_code',v_a.account_code),
  jsonb_build_object('id',v_b.id,'name',v_b.name,'owner_id',v_b.owner_id,'account_code',v_b.account_code)
 ),'messages',v_messages);
end; $$;
revoke all on function public.sen_ai_admin_conversation_detail(uuid) from public, anon;
grant execute on function public.sen_ai_admin_conversation_detail(uuid) to authenticated;

create or replace function public.sen_ai_admin_send_warning(p_conversation_id uuid,p_recipient text,p_reason text,p_report_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_c public.business_network_conversations%rowtype; v_owner_a uuid; v_owner_b uuid; v_count integer:=0;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<5 or char_length(btrim(p_reason))>1800 then raise exception 'Warning reason must be 5 to 1800 characters' using errcode='22023'; end if;
 select * into v_c from public.business_network_conversations where id=p_conversation_id;
 if not found then raise exception 'Conversation not found'; end if;
 select owner_id into v_owner_a from public.businesses where id=v_c.business_a_id;
 select owner_id into v_owner_b from public.businesses where id=v_c.business_b_id;
 if p_recipient in ('a','both') and v_owner_a is not null then
  insert into public.sen_ai_account_notices(user_id,report_id,message,category) values(v_owner_a,p_report_id,'SEN AI admin warning: '||btrim(p_reason),'moderation'); v_count:=v_count+1;
 end if;
 if p_recipient in ('b','both') and v_owner_b is not null and (p_recipient<>'both' or v_owner_b<>v_owner_a) then
  insert into public.sen_ai_account_notices(user_id,report_id,message,category) values(v_owner_b,p_report_id,'SEN AI admin warning: '||btrim(p_reason),'moderation'); v_count:=v_count+1;
 end if;
 if p_recipient not in ('a','b','both') then raise exception 'Invalid warning recipient'; end if;
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details)
 values('send_warning','conversation',p_conversation_id,btrim(p_reason),jsonb_build_object('recipient',p_recipient,'report_id',p_report_id,'notices_created',v_count));
 return jsonb_build_object('ok',true,'notices_created',v_count);
end; $$;
revoke all on function public.sen_ai_admin_send_warning(uuid,text,text,uuid) from public, anon;
grant execute on function public.sen_ai_admin_send_warning(uuid,text,text,uuid) to authenticated;

create or replace function public.sen_ai_admin_hold_order(p_order_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_order public.business_orders%rowtype; v_seller uuid;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if char_length(btrim(coalesce(p_reason,'')))<5 or char_length(btrim(p_reason))>1800 then raise exception 'A clear hold reason is required' using errcode='22023'; end if;
 select * into v_order from public.business_orders where id=p_order_id for update;
 if not found then raise exception 'Order not found'; end if;
 if v_order.status in ('completed','cancelled') then raise exception 'Completed or cancelled orders cannot be placed on hold'; end if;
 update public.business_orders set status='on_hold',updated_at=now() where id=p_order_id;
 v_seller:=v_order.owner_id;
 if v_order.customer_user_id is not null then
  insert into public.sen_ai_buyer_notices(order_id,buyer_user_id,message,notice_type,created_by)
  values(p_order_id,v_order.customer_user_id,'Your order has been placed on hold while SEN AI investigates. Reason: '||btrim(p_reason),'order_blocked',auth.uid());
 end if;
 if v_seller is not null then
  insert into public.sen_ai_account_notices(user_id,message,category)
  values(v_seller,'Order '||left(p_order_id::text,8)||' has been placed on hold while SEN AI investigates. Reason: '||btrim(p_reason),'order');
 end if;
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details)
 values('hold_order','order',p_order_id,btrim(p_reason),jsonb_build_object('buyer_user_id',v_order.customer_user_id,'seller_user_id',v_seller,'previous_status',v_order.status));
 return jsonb_build_object('ok',true,'order_status','on_hold','buyer_notified',v_order.customer_user_id is not null,'seller_notified',v_seller is not null);
end; $$;
revoke all on function public.sen_ai_admin_hold_order(uuid,text) from public, anon;
grant execute on function public.sen_ai_admin_hold_order(uuid,text) to authenticated;
