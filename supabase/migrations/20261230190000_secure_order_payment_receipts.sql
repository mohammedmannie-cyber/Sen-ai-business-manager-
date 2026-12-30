-- Secure buyer payment submissions and immutable SEN AI receipts.
-- Payment confirmation is admin/service controlled; a buyer claim never marks an order paid.

alter table public.business_orders
  add column if not exists payment_status text not null default 'pending'
    check (payment_status in ('pending','submitted','verifying','paid_verified','on_hold','rejected')),
  add column if not exists payment_reference text,
  add column if not exists payment_submitted_at timestamptz,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_verified_by uuid;

create table if not exists public.sen_ai_payment_submissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.business_orders(id) on delete restrict,
  buyer_user_id uuid not null references auth.users(id) on delete restrict,
  payment_method text not null,
  transaction_reference text,
  evidence_path text,
  buyer_note text,
  status text not null default 'submitted' check (status in ('submitted','verifying','approved','rejected','on_hold')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  admin_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.sen_ai_payment_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  order_id uuid not null unique references public.business_orders(id) on delete restrict,
  submission_id uuid not null unique references public.sen_ai_payment_submissions(id) on delete restrict,
  buyer_user_id uuid not null references auth.users(id) on delete restrict,
  seller_user_id uuid not null references auth.users(id) on delete restrict,
  shop_name text not null,
  shop_account_code text,
  shop_location text,
  shop_phone text,
  buyer_name text,
  buyer_account_code text,
  amount numeric(14,2) not null check (amount >= 0),
  currency_code text not null,
  payment_method text not null,
  transaction_reference text,
  paid_at timestamptz not null,
  verified_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.sen_ai_payment_submissions enable row level security;
alter table public.sen_ai_payment_receipts enable row level security;

drop policy if exists "Buyer submits own order payment" on public.sen_ai_payment_submissions;
create policy "Buyer submits own order payment" on public.sen_ai_payment_submissions
for insert to authenticated with check (
  buyer_user_id = auth.uid()
  and exists (select 1 from public.business_orders o where o.id = order_id and o.customer_user_id = auth.uid())
);
drop policy if exists "Buyer and seller read payment submissions" on public.sen_ai_payment_submissions;
create policy "Buyer and seller read payment submissions" on public.sen_ai_payment_submissions
for select to authenticated using (
  buyer_user_id = auth.uid()
  or exists (select 1 from public.business_orders o where o.id = order_id and o.owner_id = auth.uid())
  or public.sen_ai_is_platform_admin()
);
drop policy if exists "Buyer and seller read receipt" on public.sen_ai_payment_receipts;
create policy "Buyer and seller read receipt" on public.sen_ai_payment_receipts
for select to authenticated using (
  buyer_user_id = auth.uid() or seller_user_id = auth.uid() or public.sen_ai_is_platform_admin()
);

alter table public.sen_ai_account_notices drop constraint if exists sen_ai_account_notices_category_check;
alter table public.sen_ai_account_notices add constraint sen_ai_account_notices_category_check check (category = any (array['moderation','urgent_report','order','payment_review','payment_verified']));
alter table public.sen_ai_buyer_notices drop constraint if exists sen_ai_buyer_notices_notice_type_check;
alter table public.sen_ai_buyer_notices add constraint sen_ai_buyer_notices_notice_type_check
  check (notice_type = any (array['order_blocked','refund_requested','refund_processed','order_rejected','payment_verified','payment_on_hold','payment_rejected']));

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.sen_ai_payment_write_tokens (
  transaction_id bigint not null,
  order_id uuid not null,
  actor_id uuid not null,
  primary key (transaction_id, order_id, actor_id)
);
revoke all on private.sen_ai_payment_write_tokens from public, anon, authenticated;

create or replace function public.sen_ai_protect_order_payment_state()
returns trigger language plpgsql security definer set search_path = '' as $
declare v_authorized boolean := false;
begin
  if coalesce(auth.role(),'') = 'service_role' or public.sen_ai_is_platform_admin() then
    return new;
  end if;
  if new.payment_status is distinct from old.payment_status
     or new.payment_reference is distinct from old.payment_reference
     or new.payment_submitted_at is distinct from old.payment_submitted_at
     or new.payment_verified_at is distinct from old.payment_verified_at
     or new.payment_verified_by is distinct from old.payment_verified_by
     or (lower(coalesce(new.status,'')) in ('paid','payment_approved','payment_verified','completed_paid')
         and lower(coalesce(old.status,'')) not in ('paid','payment_approved','payment_verified','completed_paid')) then
    delete from private.sen_ai_payment_write_tokens
      where transaction_id = txid_current() and order_id = new.id and actor_id = auth.uid();
    get diagnostics v_authorized = row_count;
    if not v_authorized then
      raise exception 'Payment status is controlled by the secure SEN AI payment review process.' using errcode='42501';
    end if;
  end if;
  return new;
end $;

drop trigger if exists protect_order_payment_state on public.business_orders;
create trigger protect_order_payment_state before update on public.business_orders
for each row execute function public.sen_ai_protect_order_payment_state();

create or replace function public.sen_ai_submit_order_payment(
  p_order_id uuid, p_payment_method text, p_transaction_reference text default null,
  p_evidence_path text default null, p_buyer_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.business_orders%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_order from public.business_orders where id=p_order_id for update;
  if not found or v_order.customer_user_id is distinct from auth.uid() then raise exception 'Order not found' using errcode='42501'; end if;
  if v_order.payment_status='paid_verified' then raise exception 'Payment is already verified'; end if;
  if char_length(btrim(coalesce(p_payment_method,'')))<2 then raise exception 'Payment method is required'; end if;
  insert into public.sen_ai_payment_submissions(order_id,buyer_user_id,payment_method,transaction_reference,evidence_path,buyer_note)
  values(p_order_id,auth.uid(),btrim(p_payment_method),nullif(btrim(p_transaction_reference),''),nullif(btrim(p_evidence_path),''),nullif(btrim(p_buyer_note),'')) returning id into v_id;
  insert into private.sen_ai_payment_write_tokens(transaction_id,order_id,actor_id) values(txid_current(),p_order_id,auth.uid());
  update public.business_orders set payment_status='submitted',payment_reference=nullif(btrim(p_transaction_reference),''),payment_submitted_at=now(),updated_at=now() where id=p_order_id;
  insert into public.sen_ai_account_notices(user_id,message,category)
  values(v_order.owner_id,'Buyer submitted payment information for order '||p_order_id::text||'. Payment is not confirmed; wait for SEN AI verification.','payment_review');
  return jsonb_build_object('ok',true,'submission_id',v_id,'payment_status','submitted','receipt_status','not_issued');
end $$;

create or replace function public.sen_ai_admin_review_order_payment(
  p_submission_id uuid, p_action text, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sub public.sen_ai_payment_submissions%rowtype; v_order public.business_orders%rowtype;
  v_business public.businesses%rowtype; v_receipt text; v_receipt_id uuid;
begin
  if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if char_length(btrim(coalesce(p_reason,'')))<5 then raise exception 'A clear admin reason is required' using errcode='22023'; end if;
  select * into v_sub from public.sen_ai_payment_submissions where id=p_submission_id for update;
  if not found then raise exception 'Payment submission not found'; end if;
  select * into v_order from public.business_orders where id=v_sub.order_id for update;
  select * into v_business from public.businesses where id=v_order.business_id;
  if p_action='approve' then
    if v_order.payment_status='paid_verified' then raise exception 'Payment already verified'; end if;
    update public.sen_ai_payment_submissions set status='approved',reviewed_by=auth.uid(),reviewed_at=now(),admin_reason=btrim(p_reason) where id=p_submission_id;
    insert into private.sen_ai_payment_write_tokens(transaction_id,order_id,actor_id) values(txid_current(),v_order.id,auth.uid());
    update public.business_orders set payment_status='paid_verified',payment_verified_at=now(),payment_verified_by=auth.uid(),status=case when status in ('pending_payment','awaiting_payment') then 'confirmed' else status end,updated_at=now() where id=v_order.id;
    v_receipt := 'SEN-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    insert into public.sen_ai_payment_receipts(receipt_number,order_id,submission_id,buyer_user_id,seller_user_id,shop_name,shop_account_code,shop_location,shop_phone,buyer_name,buyer_account_code,amount,currency_code,payment_method,transaction_reference,paid_at,verified_by)
    values(v_receipt,v_order.id,p_submission_id,v_order.customer_user_id,v_order.owner_id,v_business.name,v_business.account_code,coalesce(v_business.country,'')||case when cardinality(v_business.operating_areas)>0 then ' · '||array_to_string(v_business.operating_areas,', ') else '' end,null,(select coalesce(email,'Buyer') from auth.users where id=v_order.customer_user_id),null,v_order.total_amount,v_order.currency_code,v_sub.payment_method,v_sub.transaction_reference,now(),auth.uid())
    returning id into v_receipt_id;
    insert into public.sen_ai_buyer_notices(order_id,buyer_user_id,message,notice_type,created_by)
    values(v_order.id,v_order.customer_user_id,'SEN AI verified your payment. Receipt '||v_receipt||' has been issued.', 'payment_verified',auth.uid());
    insert into public.sen_ai_account_notices(user_id,message,category)
    values(v_order.owner_id,'SEN AI verified payment for order '||v_order.id::text||'. Receipt '||v_receipt||'. '||btrim(p_reason),'payment_verified');
    insert into public.sen_ai_admin_audit_log(actor_user_id,action,target_type,target_id,reason,details)
    values(auth.uid(),'approve_order_payment','order',v_order.id,btrim(p_reason),jsonb_build_object('receipt_number',v_receipt,'submission_id',p_submission_id));
    return jsonb_build_object('ok',true,'payment_status','paid_verified','receipt_id',v_receipt_id,'receipt_number',v_receipt);
  elsif p_action in ('hold','reject') then
    update public.sen_ai_payment_submissions set status=case when p_action='hold' then 'on_hold' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now(),admin_reason=btrim(p_reason) where id=p_submission_id;
    insert into private.sen_ai_payment_write_tokens(transaction_id,order_id,actor_id) values(txid_current(),v_order.id,auth.uid());
    update public.business_orders set payment_status=case when p_action='hold' then 'on_hold' else 'rejected' end,updated_at=now() where id=v_order.id;
    insert into public.sen_ai_buyer_notices(order_id,buyer_user_id,message,notice_type,created_by)
    values(v_order.id,v_order.customer_user_id,'SEN AI payment review: '||btrim(p_reason),case when p_action='hold' then 'payment_on_hold' else 'payment_rejected' end,auth.uid());
    insert into public.sen_ai_account_notices(user_id,message,category)
    values(v_order.owner_id,'SEN AI payment review for order '||v_order.id::text||': '||btrim(p_reason),'payment_review');
    insert into public.sen_ai_admin_audit_log(actor_user_id,action,target_type,target_id,reason,details)
    values(auth.uid(),case when p_action='hold' then 'hold_order_payment' else 'reject_order_payment' end,'order',v_order.id,btrim(p_reason),jsonb_build_object('submission_id',p_submission_id));
    return jsonb_build_object('ok',true,'payment_status',case when p_action='hold' then 'on_hold' else 'rejected' end);
  else raise exception 'Unsupported payment review action'; end if;
end $$;

revoke all on function public.sen_ai_submit_order_payment(uuid,text,text,text,text) from public, anon;
grant execute on function public.sen_ai_submit_order_payment(uuid,text,text,text,text) to authenticated;
revoke all on function public.sen_ai_admin_review_order_payment(uuid,text,text) from public, anon, authenticated;
grant execute on function public.sen_ai_admin_review_order_payment(uuid,text,text) to authenticated;
