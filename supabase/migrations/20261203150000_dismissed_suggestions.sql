-- Suggestions a user dismissed ("Not interested" on a recommendation card), so
-- their recommendation rows stop showing them and fill from further down the
-- provider's list. Search by name still finds them.
--
-- Private to the user: nobody else, signed in or not, reads them (INV-002),
-- even while their library is public. Only the provider's id is kept, never
-- provider data (INV-007), and nothing here ever reaches a provider (INV-006):
-- the rows are filtered after the shared, per-genre cache.
create table public.dismissed_suggestions (
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  provider public.provider not null,
  media_type public.media_type not null,
  -- The same id rule as the Add forms (PROVIDER_ID in src/app/search/shared.ts).
  provider_id text not null check (provider_id ~ '^[0-9]{1,12}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, provider, media_type, provider_id),
  -- Only what a recommendation row can show: TMDB films and TV, IGDB games,
  -- Hardcover books. Never an own entry (manual, Other).
  constraint dismissed_suggestions_provider_type check (
    (provider = 'tmdb' and media_type in ('movie', 'show'))
    or (provider = 'igdb' and media_type = 'game')
    or (provider = 'hardcover' and media_type = 'book')
  )
);

alter table public.dismissed_suggestions enable row level security;

create policy "owner reads own dismissed suggestions"
  on public.dismissed_suggestions for select
  to authenticated
  using (user_id = (select auth.uid()));

-- The primary key starts with user_id, so a duplicate can only be the caller's
-- own row: its error says nothing about anyone else's dismissals.
create policy "owner inserts own dismissed suggestions"
  on public.dismissed_suggestions for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owner deletes own dismissed suggestions"
  on public.dismissed_suggestions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- New tables aren't exposed automatically (20261203120000_explicit_api_grants.sql).
-- No update policy, so no update grant; anon gets nothing.
grant select, insert, delete on table public.dismissed_suggestions to authenticated, service_role;
