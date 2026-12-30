drop policy if exists "Business members read network conversations" on public.business_network_conversations;
create policy "Business members read network conversations" on public.business_network_conversations for select to authenticated using (
 (public.sen_ai_is_business_member(business_a_id) or public.sen_ai_is_business_member(business_b_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=id and r.is_blocked=true)
);
drop policy if exists "Participants read network calls" on public.business_network_calls;
create policy "Participants read network calls" on public.business_network_calls for select to authenticated using (
 (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=business_network_calls.conversation_id and r.is_blocked=true)
);
drop policy if exists "Business members start network calls" on public.business_network_calls;
create policy "Business members start network calls" on public.business_network_calls for insert to authenticated with check (
 initiated_by=auth.uid() and public.sen_ai_is_business_member(caller_business_id)
 and exists(select 1 from public.business_network_conversations c where c.id=conversation_id
  and ((c.business_a_id=caller_business_id and c.business_b_id=callee_business_id) or (c.business_b_id=caller_business_id and c.business_a_id=callee_business_id))
  and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=c.id and r.is_blocked=true))
);
drop policy if exists "Callee or caller updates network call status" on public.business_network_calls;
create policy "Callee or caller updates network call status" on public.business_network_calls for update to authenticated using (
 (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=business_network_calls.conversation_id and r.is_blocked=true)
) with check (
 (public.sen_ai_is_business_member(caller_business_id) or public.sen_ai_is_business_member(callee_business_id))
 and not exists(select 1 from public.sen_ai_admin_chat_restrictions r where r.conversation_id=business_network_calls.conversation_id and r.is_blocked=true)
);
