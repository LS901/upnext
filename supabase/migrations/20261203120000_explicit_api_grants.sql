-- Explicit table grants for the Data API roles.
--
-- The hosted project doesn't expose new tables automatically (its default
-- privileges give anon, authenticated and service_role no select, insert,
-- update or delete), and supabase/config.jsonc now sets
-- `auto_expose_new_tables: false` so local matches it. Every earlier migration
-- relied on the old automatic grants, so this grants the same privileges
-- explicitly. Row-level security, on for every table here, still decides which
-- rows each role can read or change.
--
-- A new table needs its own grant in the migration that creates it.

grant select, insert, update, delete on table
  public.profiles,
  public.items,
  public.seasons,
  public.book_series,
  public.library_entries,
  public.entry_notes,
  public.progress_exclusions,
  public.book_exclusions,
  public.lists,
  public.list_entries,
  public.user_genre_pins
to anon, authenticated, service_role;

-- The backfill stays callable by the server only (its migration revokes it
-- from public, anon and authenticated); service_role used to get it
-- automatically.
grant execute on function public.backfill_up_next() to service_role;
