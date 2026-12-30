create table if not exists public.sen_ai_account_notices (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 report_id uuid references public.sen_ai_admin_reports(id) on delete cascade,
 message text not null check(char_length(btrim(message)) between 5 and 2000),
 category text not null default 'moderation' check(category in ('moderation','urgent_report','order')),
 created_at timestamptz not null default now(), read_at timestamptz
);
alter table public.sen_ai_account_notices enable row level security;
drop policy if exists "Users read own admin notices" on public.sen_ai_account_notices;
create policy "Users read own admin notices" on public.sen_ai_account_notices for select to authenticated using(user_id=auth.uid());
drop policy if exists "Platform admins read account notices" on public.sen_ai_account_notices;
create policy "Platform admins read account notices" on public.sen_ai_account_notices for select to authenticated using(public.sen_ai_is_platform_admin());

create or replace function public.sen_ai_admin_report_action(p_report_id uuid,p_status text,p_owner_note text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_report public.sen_ai_admin_reports%rowtype;
begin
 if not public.sen_ai_is_platform_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_status not in ('investigating','resolved','dismissed') then raise exception 'Unsupported report status'; end if;
 select * into v_report from public.sen_ai_admin_reports where id=p_report_id for update;
 if not found then raise exception 'Report not found'; end if;
 update public.sen_ai_admin_reports set status=p_status,owner_notice=nullif(btrim(p_owner_note),''),reviewed_by=auth.uid(),reviewed_at=now() where id=p_report_id;
 if v_report.reported_user_id is not null and char_length(btrim(coalesce(p_owner_note,'')))>=5 then
  insert into public.sen_ai_account_notices(user_id,report_id,message,category) values(v_report.reported_user_id,p_report_id,p_owner_note,case when v_report.urgency='urgent' then 'urgent_report' else 'moderation' end);
 end if;
 insert into public.sen_ai_admin_audit_log(action,target_type,target_id,reason,details) values('report_'||p_status,'report',p_report_id,coalesce(nullif(btrim(p_owner_note),''),'Status update'),jsonb_build_object('urgency',v_report.urgency,'reported_user_id',v_report.reported_user_id));
 return jsonb_build_object('ok',true,'status',p_status,'account_owner_notified',v_report.reported_user_id is not null and char_length(btrim(coalesce(p_owner_note,'')))>=5);
end; $$;
revoke all on function public.sen_ai_admin_report_action(uuid,text,text) from public;
grant execute on function public.sen_ai_admin_report_action(uuid,text,text) to authenticated;
