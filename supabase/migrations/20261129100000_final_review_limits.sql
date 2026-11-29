-- Final review: an entry may point only at a catalogue item or the user's own manual
-- item (INV-001), and the database holds the manual-title and username limits the
-- actions already enforce.

drop policy "owner inserts own entries" on public.library_entries;
create policy "owner inserts own entries"
  on public.library_entries for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (item_id is null or exists (
      select 1 from public.items i
      where i.id = library_entries.item_id
        and (i.owner_id is null or i.owner_id = (select auth.uid()))
    ))
  );

drop policy "owner updates own entries" on public.library_entries;
create policy "owner updates own entries"
  on public.library_entries for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (item_id is null or exists (
      select 1 from public.items i
      where i.id = library_entries.item_id
        and (i.owner_id is null or i.owner_id = (select auth.uid()))
    ))
  );

alter table public.items
  add constraint items_manual_title_length
  check (provider <> 'manual' or char_length(btrim(title)) between 1 and 200);

-- Same rule as the settings action. The signup trigger makes 'user-' + 8 characters.
alter table public.profiles
  add constraint profiles_username_format
  check (username ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$');
