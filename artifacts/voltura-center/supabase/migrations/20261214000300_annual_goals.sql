create table public.annual_goals (
  year integer primary key check (year between 2000 and 2200),
  revenue_target bigint not null default 0 check (revenue_target >= 0),
  profit_target bigint not null default 0 check (profit_target >= 0),
  orders_target integer not null default 0 check (orders_target >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.annual_goals enable row level security;

create policy "annual_goals: admin only" on public.annual_goals
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select, insert, update, delete on public.annual_goals to authenticated;

create trigger annual_goals_updated_at
  before update on public.annual_goals
  for each row execute function public.set_updated_at();
