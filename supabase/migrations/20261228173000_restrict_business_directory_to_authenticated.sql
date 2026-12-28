revoke all on function public.sen_ai_search_business_directory(text) from public;
revoke all on function public.sen_ai_search_business_directory(text) from anon;
grant execute on function public.sen_ai_search_business_directory(text) to authenticated;
