-- SEN AI: unique public business account codes and secure guest chat sessions.
alter table public.businesses add column if not exists account_code text;

update public.businesses
set account_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
where account_code is null or btrim(account_code) = '';

alter table public.businesses
  alter column account_code set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
alter table public.businesses
  alter column account_code set not null;

create unique index if not exists businesses_account_code_uidx
  on public.businesses (account_code);

alter table public.businesses
  add constraint businesses_account_code_format_check
  check (account_code ~ '^[A-F0-9]{10}$');

alter table public.business_conversations
  add column if not exists customer_token_hash text;

create index if not exists business_conversations_business_updated_idx
  on public.business_conversations (business_id, updated_at desc);
