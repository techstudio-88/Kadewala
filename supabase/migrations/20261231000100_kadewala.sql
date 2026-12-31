create table public.kadewala_members (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.kadewala_customers (
 id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 100),
 phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'), category text not null default 'Retail' check (category in ('Retail','Painter','Contractor','Other')),
 notes text not null default '' check (length(notes)<=500), due_on date,
 opted_in boolean not null default false, interval_days integer check (interval_days between 1 and 90), next_on date,
 created_at timestamptz not null default now(), check (not opted_in or phone is not null),
 check ((interval_days is null and next_on is null) or (interval_days is not null and next_on is not null and opted_in))
);
create table public.kadewala_entries (
 id uuid primary key, customer_id uuid not null references public.kadewala_customers(id),
 kind text not null check (kind in ('credit','payment')), amount_paise bigint not null check (amount_paise between 1 and 10000000000),
 note text not null default '' check (length(note)<=300), occurred_on date not null, created_at timestamptz not null default now(),
 actor_id uuid references auth.users(id) on delete set null
);
create index kadewala_entries_customer on public.kadewala_entries(customer_id);
create index kadewala_entries_date on public.kadewala_entries(occurred_on desc, id desc);
create index kadewala_customers_reminders on public.kadewala_customers(next_on) where opted_in;
create table public.kadewala_reminder_log (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.kadewala_customers(id),
 scheduled_on date not null, status text not null default 'pending' check (status in ('pending','accepted','failed','uncertain','skipped')),
 provider_id text, detail text, created_at timestamptz not null default now(), unique(customer_id, scheduled_on)
);
create index kadewala_log_date on public.kadewala_reminder_log(created_at desc,id desc);
alter table public.kadewala_members enable row level security;
alter table public.kadewala_customers enable row level security;
alter table public.kadewala_entries enable row level security;
alter table public.kadewala_reminder_log enable row level security;
revoke all on public.kadewala_members, public.kadewala_customers, public.kadewala_entries, public.kadewala_reminder_log from anon, authenticated;
grant select, insert(name,phone,category,notes,due_on,opted_in,interval_days,next_on), update(name,phone,category,notes,due_on,opted_in,interval_days,next_on) on public.kadewala_customers to authenticated;
grant select on public.kadewala_entries, public.kadewala_reminder_log to authenticated;
grant select, insert, update on public.kadewala_customers, public.kadewala_entries, public.kadewala_reminder_log to service_role;
create function public.kadewala_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.kadewala_members where user_id=auth.uid());
$$;
revoke all on function public.kadewala_member() from public, anon, authenticated;
grant execute on function public.kadewala_member() to authenticated;
create policy kadewala_customers_select on public.kadewala_customers for select to authenticated using ((select public.kadewala_member()));
create policy kadewala_customers_insert on public.kadewala_customers for insert to authenticated with check ((select public.kadewala_member()));
create policy kadewala_customers_update on public.kadewala_customers for update to authenticated using ((select public.kadewala_member())) with check ((select public.kadewala_member()));
create policy kadewala_entries_select on public.kadewala_entries for select to authenticated using ((select public.kadewala_member()));
create policy kadewala_logs_select on public.kadewala_reminder_log for select to authenticated using ((select public.kadewala_member()));
create function public.kadewala_post_entry(p_id uuid,p_customer uuid,p_kind text,p_amount bigint,p_note text,p_date date) returns uuid language plpgsql security definer set search_path='' as $$
declare current_balance bigint;
begin
 if not public.kadewala_member() then raise exception 'Shop access required' using errcode='42501'; end if;
 perform 1 from public.kadewala_customers where id=p_customer for update;
 if not found then raise exception 'Customer not found'; end if;
 if exists(select 1 from public.kadewala_entries where id=p_id and customer_id=p_customer and kind=p_kind and amount_paise=p_amount and note=coalesce(p_note,'') and occurred_on=p_date) then return p_id; end if;
 if p_date > (now() at time zone 'Asia/Kolkata')::date or p_date < date '2000-01-01' then raise exception 'Invalid transaction date'; end if;
 select coalesce(sum(case when kind='credit' then amount_paise else -amount_paise end),0) into current_balance from public.kadewala_entries where customer_id=p_customer;
 if p_kind='payment' and p_amount>current_balance then raise exception 'Payment exceeds the outstanding balance'; end if;
 insert into public.kadewala_entries(id,customer_id,kind,amount_paise,note,occurred_on,actor_id) values(p_id,p_customer,p_kind,p_amount,coalesce(p_note,''),p_date,auth.uid());
 if p_kind='payment' and p_amount=current_balance then
  update public.kadewala_customers set interval_days=null,next_on=null,due_on=null where id=p_customer;
 end if;
 return p_id;
end $$;
revoke all on function public.kadewala_post_entry(uuid,uuid,text,bigint,text,date) from public, anon, authenticated;
grant execute on function public.kadewala_post_entry(uuid,uuid,text,bigint,text,date) to authenticated;
create function public.kadewala_claim_reminder(p_day date) returns table(job_id uuid) language plpgsql security definer set search_path='' as $$
declare c record; claimed uuid;
begin
 for c in select k.id,k.next_on,k.interval_days from public.kadewala_customers k
  where k.opted_in and k.next_on<=p_day and exists (select 1 from public.kadewala_entries e where e.customer_id=k.id group by e.customer_id having sum(case when e.kind='credit' then e.amount_paise else -e.amount_paise end)>0)
  order by k.next_on,k.id limit 1 for update of k skip locked
 loop
  insert into public.kadewala_reminder_log(customer_id,scheduled_on) values(c.id,p_day) on conflict(customer_id,scheduled_on) do nothing returning id into claimed;
  update public.kadewala_customers set next_on=p_day+c.interval_days where id=c.id;
  if claimed is not null then return query select claimed; end if;
 end loop;
end $$;
revoke all on function public.kadewala_claim_reminder(date) from public, anon, authenticated;
grant execute on function public.kadewala_claim_reminder(date) to service_role;
create function public.kadewala_reminder_payload(p_job uuid) returns table(phone text, customer_name text, balance bigint) language sql stable security definer set search_path='' as $$
 select c.phone,c.name,sum(case when e.kind='credit' then e.amount_paise else -e.amount_paise end)::bigint
 from public.kadewala_reminder_log l join public.kadewala_customers c on c.id=l.customer_id join public.kadewala_entries e on e.customer_id=c.id
 where l.id=p_job and l.status='pending' and l.scheduled_on=(now() at time zone 'Asia/Kolkata')::date and c.opted_in and c.interval_days is not null and c.phone is not null
 group by c.id having sum(case when e.kind='credit' then e.amount_paise else -e.amount_paise end)>0;
$$;
revoke all on function public.kadewala_reminder_payload(uuid) from public, anon, authenticated;
grant execute on function public.kadewala_reminder_payload(uuid) to service_role;
