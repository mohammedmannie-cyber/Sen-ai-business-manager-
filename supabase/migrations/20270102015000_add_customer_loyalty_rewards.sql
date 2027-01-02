-- Customer loyalty and rewards: points are granted once when a signed-in customer's order first becomes completed.
create table if not exists public.business_loyalty_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  points_per_reward_unit integer not null default 1000 check (points_per_reward_unit > 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.business_loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (length(btrim(title)) between 2 and 100),
  description text,
  points_cost integer not null check (points_cost > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists business_loyalty_rewards_business_idx on public.business_loyalty_rewards(business_id, active);
create table if not exists public.customer_loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  updated_at timestamptz not null default now(),
  unique (business_id, customer_user_id)
);
create table if not exists public.customer_loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.customer_loyalty_accounts(id) on delete cascade,
  order_id uuid references public.business_orders(id) on delete set null,
  reward_id uuid references public.business_loyalty_rewards(id) on delete set null,
  points integer not null check (points <> 0),
  kind text not null check (kind in ('earned','redeemed','adjustment')),
  description text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists customer_loyalty_one_earn_per_order on public.customer_loyalty_transactions(order_id) where kind='earned' and order_id is not null;
create index if not exists customer_loyalty_transactions_customer_idx on public.customer_loyalty_transactions(business_id,customer_user_id,created_at desc);
alter table public.business_loyalty_settings enable row level security;
alter table public.business_loyalty_rewards enable row level security;
alter table public.customer_loyalty_accounts enable row level security;
alter table public.customer_loyalty_transactions enable row level security;
create policy "Business owners manage loyalty settings" on public.business_loyalty_settings for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid()))) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create policy "Customers read enabled loyalty settings" on public.business_loyalty_settings for select to authenticated using (enabled);
create policy "Customers read active loyalty rewards" on public.business_loyalty_rewards for select to authenticated using (active or exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create policy "Business owners manage loyalty rewards" on public.business_loyalty_rewards for all to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid()))) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create policy "Customers read own loyalty account" on public.customer_loyalty_accounts for select to authenticated using (customer_user_id=(select auth.uid()));
create policy "Business owners read loyalty accounts" on public.customer_loyalty_accounts for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create policy "Customers read own loyalty transactions" on public.customer_loyalty_transactions for select to authenticated using (customer_user_id=(select auth.uid()));
create policy "Business owners read loyalty transactions" on public.customer_loyalty_transactions for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid())));
create or replace function public.award_loyalty_points_on_completed_order() returns trigger language plpgsql security definer set search_path='' as $$
declare v_enabled boolean; v_unit integer; v_points integer; v_account_id uuid; v_inserted_id uuid;
begin
 if new.status<>'completed' or old.status='completed' or new.customer_user_id is null then return new; end if;
 select s.enabled,s.points_per_reward_unit into v_enabled,v_unit from public.business_loyalty_settings s where s.business_id=new.business_id;
 if coalesce(v_enabled,false) is not true then return new; end if;
 v_points:=floor(greatest(new.total_amount,0)/greatest(coalesce(v_unit,1000),1))::integer;
 if v_points<1 then return new; end if;
 insert into public.customer_loyalty_accounts(business_id,customer_user_id) values(new.business_id,new.customer_user_id)
 on conflict(business_id,customer_user_id) do update set updated_at=now() returning id into v_account_id;
 insert into public.customer_loyalty_transactions(business_id,customer_user_id,account_id,order_id,points,kind,description)
 values(new.business_id,new.customer_user_id,v_account_id,new.id,v_points,'earned','Points earned for completed order '||left(new.id::text,8))
 on conflict(order_id) where kind='earned' and order_id is not null do nothing returning id into v_inserted_id;
 if v_inserted_id is not null then update public.customer_loyalty_accounts set points_balance=points_balance+v_points,lifetime_points=lifetime_points+v_points,updated_at=now() where id=v_account_id; end if;
 return new;
end; $$;
create trigger award_loyalty_points_after_order_completed after update of status on public.business_orders for each row execute function public.award_loyalty_points_on_completed_order();
create or replace function public.redeem_business_loyalty_reward(p_reward_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=(select auth.uid()); v_reward public.business_loyalty_rewards%rowtype; v_account public.customer_loyalty_accounts%rowtype;
begin
 if v_user is null then raise exception 'Sign in to redeem a reward.'; end if;
 select * into v_reward from public.business_loyalty_rewards where id=p_reward_id and active=true for update;
 if not found then raise exception 'This reward is no longer available.'; end if;
 select * into v_account from public.customer_loyalty_accounts where business_id=v_reward.business_id and customer_user_id=v_user for update;
 if not found or v_account.points_balance<v_reward.points_cost then raise exception 'You do not have enough points for this reward.'; end if;
 update public.customer_loyalty_accounts set points_balance=points_balance-v_reward.points_cost,updated_at=now() where id=v_account.id;
 insert into public.customer_loyalty_transactions(business_id,customer_user_id,account_id,reward_id,points,kind,description) values(v_reward.business_id,v_user,v_account.id,v_reward.id,-v_reward.points_cost,'redeemed','Redeemed: '||v_reward.title);
 return jsonb_build_object('success',true,'points_balance',v_account.points_balance-v_reward.points_cost);
end; $$;
revoke all on function public.award_loyalty_points_on_completed_order() from public,anon,authenticated;
revoke all on function public.redeem_business_loyalty_reward(uuid) from public,anon;
grant execute on function public.redeem_business_loyalty_reward(uuid) to authenticated;
grant select,insert,update,delete on public.business_loyalty_settings,public.business_loyalty_rewards to authenticated;
grant select on public.customer_loyalty_accounts,public.customer_loyalty_transactions to authenticated;
