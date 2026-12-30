-- Align database lifecycle states with LiveKit egress/webhook updates.
alter table public.live_stream_broadcasts
  drop constraint if exists live_stream_broadcasts_status_check;
alter table public.live_stream_broadcasts
  add constraint live_stream_broadcasts_status_check
  check (status in ('starting','active','live','running','ended','failed'));

-- Repair any pre-existing duplicate active sessions before enforcing the invariant.
with ranked as (
  select id, row_number() over (
    partition by business_id
    order by started_at desc, id desc
  ) as rn
  from public.live_stream_broadcasts
  where status in ('starting','active','live','running')
)
update public.live_stream_broadcasts b
set status = 'failed', ended_at = coalesce(b.ended_at, now())
from ranked r
where b.id = r.id and r.rn > 1;

-- A business may have at most one session that is starting or live.
create unique index if not exists live_stream_broadcasts_one_active_per_business
  on public.live_stream_broadcasts (business_id)
  where status in ('starting','active','live','running');
