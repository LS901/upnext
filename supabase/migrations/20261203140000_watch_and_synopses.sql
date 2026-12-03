-- Where to watch, new seasons and spoiler-safe synopses.
--
-- Provider text and per-region streaming data live on the shared catalogue
-- (nothing about a user ever goes to a provider): items.overview and
-- seasons.overview hold the provider synopsis, items.watch_providers the
-- per-region provider lists. All three are provider data, so the 150-day purge
-- nulls them. Unknown is null.
alter table public.items add column overview text;
alter table public.items add column watch_providers jsonb;
alter table public.seasons add column overview text;

-- The user's country and streaming services. Owner-only for everything, even
-- while the library is public (INV-002).
create table public.user_watch_services (
  user_id uuid primary key default auth.uid()
    references auth.users (id) on delete cascade,
  region text not null default 'GB' check (region ~ '^[A-Z]{2}$'),
  provider_ids int[] not null default '{}' check (cardinality(provider_ids) <= 100),
  updated_at timestamptz not null default now()
);

create trigger user_watch_services_set_updated_at
  before update on public.user_watch_services
  for each row execute function public.set_updated_at();

alter table public.user_watch_services enable row level security;

create policy "owner reads own watch services"
  on public.user_watch_services for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owner inserts own watch services"
  on public.user_watch_services for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owner updates own watch services"
  on public.user_watch_services for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owner deletes own watch services"
  on public.user_watch_services for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Explicit grants: the hosted project doesn't expose new tables by itself.
-- anon gets nothing; RLS decides the rows for the rest.
grant select, insert, update, delete on table public.user_watch_services to authenticated, service_role;
