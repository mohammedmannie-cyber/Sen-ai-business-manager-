create or replace function public.sen_ai_reject_phone_number_in_network_message()
returns trigger language plpgsql set search_path = public as $$
begin
  if NEW.content ~* '(^|[^[:alnum:]])([+]?[0-9][0-9 .()/-]{6,}[0-9])([^[:alnum:]]|$)' then
    raise exception 'Phone numbers cannot be shared in SEN AI business chat. Use your business account code instead.' using errcode = '22023';
  end if;
  return NEW;
end;
$$;
