alter table public.sen_ai_buyer_notices
 drop constraint if exists sen_ai_buyer_notices_notice_type_check;
alter table public.sen_ai_buyer_notices
 add constraint sen_ai_buyer_notices_notice_type_check
 check (notice_type = any (array['order_blocked','refund_requested','refund_processed','order_rejected','order_released']::text[]));

create or replace function public.sen_ai_admin_release_order(p_order_id uuid,p_reason text default 'Admin investigation completed')
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_order public.business_orders%rowtype;
begin
 if not public.sen_ai_is_platform_admin() then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 if char_length(btrim(coalesce(p_reason,'')))<5 or char_length(btrim(p_reason))>1800 then
  raise exception 'A clear release reason is required' using errcode='22023';
 end if;
 select * into v_order from public.business_orders where id=p_order_id for update;
 if not found then raise exception 'Order not found'; end if;
 if v_order.status <> 'on_hold' then
  return jsonb_build_object('ok',false,'message','Order is not currently on hold','order_status',v_order.status);
 end if;
 update public.business_orders set status='confirmed',updated_at=now() where id=p_order_id;
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details)
 values('release_order','order',p_order_id,btrim(p_reason),
   jsonb_build_object('previous_status','on_hold','new_status','confirmed','buyer_user_id',v_order.customer_user_id,'seller_user_id',v_order.owner_id));
 if v_order.customer_user_id is not null then
  insert into public.sen_ai_buyer_notices(order_id,buyer_user_id,message,notice_type,created_by)
  values(p_order_id,v_order.customer_user_id,'Your order has been released from SEN AI hold and is confirmed.','order_update',auth.uid());
 end if;
 if v_order.owner_id is not null then
  insert into public.sen_ai_account_notices(user_id,message,category)
  values(v_order.owner_id,'Order '||left(p_order_id::text,8)||' has been released from SEN AI hold and is confirmed.','order');
 end if;
 return jsonb_build_object('ok',true,'order_status','confirmed');
end; $$;
revoke all on function public.sen_ai_admin_release_order(uuid,text) from public, anon;
grant execute on function public.sen_ai_admin_release_order(uuid,text) to authenticated;
