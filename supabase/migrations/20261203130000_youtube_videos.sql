-- YouTube videos as the user's own TV entries.
--
-- A video is a manual item (provider 'manual', owned by the user, usually TV)
-- whose image_ref holds the YouTube video id: the thumbnail and the "Watch on
-- YouTube" link are built from it, on fixed YouTube hosts, so a manual item can
-- never point a viewer's browser at any other host. One item per video per owner.
alter table public.items
  add constraint items_manual_image_is_youtube_video
    check (provider <> 'manual' or image_ref is null or image_ref ~ '^[A-Za-z0-9_-]{11}$');

create unique index items_owner_youtube_video_idx
  on public.items (owner_id, image_ref)
  where provider = 'manual' and image_ref is not null;

-- The playlist a user syncs from, and when it was last synced (the hourly
-- check on Home claims a sync by moving synced_at). Owner-only for everything,
-- even while the library is public: an unlisted playlist's id is as good as its
-- link (INV-002).
create table public.youtube_playlists (
  user_id uuid primary key default auth.uid()
    references auth.users (id) on delete cascade,
  playlist_id text not null check (playlist_id ~ '^[A-Za-z0-9_-]{2,64}$'),
  synced_at timestamptz
);

alter table public.youtube_playlists enable row level security;

create policy "owner reads own youtube playlist"
  on public.youtube_playlists for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owner inserts own youtube playlist"
  on public.youtube_playlists for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "owner updates own youtube playlist"
  on public.youtube_playlists for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "owner deletes own youtube playlist"
  on public.youtube_playlists for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Every video a sync or a pasted link has added, kept after the entry is
-- removed, so a sync never adds a removed video back (owner said, 2026-12-03).
-- The primary key starts with user_id, so a duplicate error is only ever about
-- the caller's own row. No update or delete policy: the record only grows, and
-- goes with the user.
create table public.youtube_synced_videos (
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

alter table public.youtube_synced_videos enable row level security;

create policy "owner reads own synced videos"
  on public.youtube_synced_videos for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "owner inserts own synced videos"
  on public.youtube_synced_videos for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- Explicit grants: the hosted project doesn't expose new tables by itself.
-- anon gets nothing; RLS decides the rows for the rest.
grant select, insert, update, delete on table public.youtube_playlists to authenticated, service_role;
grant select, insert on table public.youtube_synced_videos to authenticated;
grant select, insert, update, delete on table public.youtube_synced_videos to service_role;
