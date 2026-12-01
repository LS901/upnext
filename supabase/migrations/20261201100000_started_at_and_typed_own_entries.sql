-- Dashboard and library redesign, data side: when an entry was started, own entries
-- of any type (Movie, TV, Game, Book, Other), and a retag RPC to change that type.

-- started_at: the database's alone, like finished_at. Set when an entry moves into
-- In progress (again, after a pause: a newer time), kept through pause and finish,
-- cleared on going back to Up next. Existing In progress entries stay null: no backfill.
alter table public.library_entries add column started_at timestamptz;

create function public.set_started_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.started_at = case when new.status = 'in_progress' then now() else null end;
  elsif new.status is distinct from old.status then
    new.started_at = case
      when new.status = 'in_progress' then now()
      when new.status = 'backlog' then null
      else old.started_at
    end;
  elsif current_user not in ('service_role', 'postgres') then
    new.started_at = old.started_at;
  end if;
  return new;
end;
$$;

create trigger library_entries_set_started_at
  before insert or update on public.library_entries
  for each row execute function public.set_started_at();

-- Own entries of any type. A manual item may be any type; "other" stays manual-only.
alter table public.items
  drop constraint items_manual_is_other,
  add constraint items_other_is_manual check (media_type <> 'other' or provider = 'manual');

drop policy "owner inserts own manual items" on public.items;
create policy "owner inserts own manual items"
  on public.items for insert
  to authenticated
  with check (provider = 'manual' and owner_id = (select auth.uid()));

drop policy "owner updates own manual items" on public.items;
create policy "owner updates own manual items"
  on public.items for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (provider = 'manual' and owner_id = (select auth.uid()));

-- An entry may be a TV item, but only for a manual item: a catalogue show still has
-- its entries per season.
alter table public.library_entries
  drop constraint library_entries_item_media_type_check,
  add constraint library_entries_item_media_type_check
    check (item_media_type in ('movie', 'show', 'game', 'book', 'other'));

create function public.check_show_item_is_manual()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.item_media_type = 'show' and not exists (
    select 1 from public.items i where i.id = new.item_id and i.provider = 'manual'
  ) then
    raise exception 'only a manual item can have a TV entry' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger library_entries_show_item_is_manual
  before insert or update of item_id, item_media_type on public.library_entries
  for each row execute function public.check_show_item_is_manual();

-- Retag changes the item's type and its entry's type together, so the foreign key
-- on (item_id, item_media_type) must be deferrable.
alter table public.library_entries
  drop constraint library_entries_item_id_item_media_type_fkey,
  add constraint library_entries_item_id_item_media_type_fkey
    foreign key (item_id, item_media_type)
    references public.items (id, media_type) on delete restrict
    deferrable initially immediate;

-- The TV queue is season entries plus TV item entries (manual only); every other
-- entry is in the queue of its own type.
create or replace function public.queue_backlog_entry()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status <> 'backlog' then
    new.up_next_position = null;
  elsif new.up_next_position is null then
    select coalesce(max(e.up_next_position), 0) + 1
      into new.up_next_position
      from public.library_entries e
     where e.user_id = new.user_id
       and case
             when new.season_id is not null or new.item_media_type = 'show'
               then e.season_id is not null or e.item_media_type = 'show'
             else e.item_media_type = new.item_media_type
           end;
  end if;
  return new;
end;
$$;

-- Changes the type of one of the caller's own manual items, and of their entry for it.
-- Status, play count, note and list places are untouched. queue_backlog_entry() only
-- fires on a status change, so the place in the new type's queue is set here. A retag
-- to the type the entry already has leaves the entry alone.
-- security invoker: RLS still limits it to the caller's own rows (INV-001).
create function public.retag_manual_item(p_item_id uuid, p_media_type public.media_type)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated integer;
begin
  if p_media_type is null then
    raise exception 'a type is required' using errcode = '22023';
  end if;

  set constraints public.library_entries_item_id_item_media_type_fkey deferred;

  update public.items
     set media_type = p_media_type
   where id = p_item_id
     and owner_id = (select auth.uid())
     and provider = 'manual';
  get diagnostics updated = row_count;
  if updated = 0 then
    raise exception 'no such item of yours' using errcode = 'P0002';
  end if;

  update public.library_entries e
     set item_media_type = p_media_type,
         book_version = case when p_media_type = 'book' then coalesce(e.book_version, 'print') else null end,
         up_next_position = case
           when e.status = 'backlog' then (
             select coalesce(max(o.up_next_position), 0) + 1
               from public.library_entries o
              where o.user_id = e.user_id
                and o.id <> e.id
                and case
                      when p_media_type = 'show' then o.season_id is not null or o.item_media_type = 'show'
                      else o.item_media_type = p_media_type
                    end
           )
           else null
         end
   where e.item_id = p_item_id
     and e.user_id = (select auth.uid())
     -- The same type again changes nothing: an Up next entry keeps its place.
     and e.item_media_type is distinct from p_media_type;
end;
$$;

revoke execute on function public.retag_manual_item(uuid, public.media_type) from public, anon;
grant execute on function public.retag_manual_item(uuid, public.media_type) to authenticated;
