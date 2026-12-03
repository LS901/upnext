import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MediaType } from "@/lib/providers/types";
import type { Database } from "@/lib/supabase/database.types";
import { fetchAll, fetchAllIn } from "@/lib/supabase/fetch-all";
import { summarise, upcoming, withoutHidden, type DashboardStats, type RadarEntry } from "./dashboard-summary";
import { pickNewSeasons, type CatalogueSeason, type TrackedSeason } from "./new-seasons";
import { getMyLibrary, imageUrl, type LibraryView } from "./queries";
import { filterView, type TabType } from "./type-filter";
import type { QueueType } from "./up-next-order";

type Client = SupabaseClient<Database>;

export type FinishedEntry = {
  entryId: string;
  /** The item whose panel holds the entry (for a season, its show). */
  itemId: string;
  title: string;
  mediaType: MediaType;
  bookVersion: "print" | "audio" | null;
  imageUrl: string | null;
  seasonNumber: number | null;
  finishedAt: string;
};

export type Dashboard = {
  /** The whole library: the tab counts come from it. `stats` is for the chosen type only, and on All leaves out hidden queues' Up next. */
  library: LibraryView;
  stats: DashboardStats;
  radar: RadarEntry[];
  recentlyFinished: FinishedEntry[];
  /** Seasons of followed shows not yet added; empty except on All and TV. */
  newSeasons: CatalogueSeason[];
};

export const RECENTLY_FINISHED_LIMIT = 6;

const ITEM_COLUMNS = "id, provider, media_type, title, image_ref, release_date";
const SEASON_COLUMNS = `season_number, air_date, show:items(id, provider, title, image_ref)`;

/**
 * The signed-in user's dashboard. Pass the user's own client: it can read other
 * users' public entries too, so every query is filtered to `userId` (INV-001).
 * `today` is a YYYY-MM-DD string. On All, the queues in `hidden` (the Show
 * boxes) are left out of the Up next number, as they are out of the cards.
 */
export async function getDashboard(
  supabase: Client,
  userId: string,
  today: string,
  tab: TabType = "all",
  hidden: readonly QueueType[] = [],
): Promise<Dashboard> {
  const type = tab === "all" ? undefined : tab;
  const [library, radar, recentlyFinished, newSeasons] = await Promise.all([
    getMyLibrary(supabase, userId),
    getRadar(supabase, userId, today, type),
    getRecentlyFinished(supabase, userId, type),
    tab === "all" || tab === "show" ? getNewSeasons(supabase, userId, today) : [],
  ]);
  return { library, stats: summarise(withoutHidden(filterView(library, tab), tab, hidden)), radar, recentlyFinished, newSeasons };
}

/** Up next entries not out yet; with a `type`, only that type's (a season is TV). */
export async function getRadar(supabase: Client, userId: string, today: string, type?: QueueType): Promise<RadarEntry[]> {
  const [itemEntries, seasonEntries] = await Promise.all([
    // On TV only seasons reach the radar: an own TV entry is a manual item, which has no release date.
    type === "show"
      ? []
      : fetchAll((from, to) => {
          const query = supabase
            .from("library_entries")
            .select(`id, book_version, item:items!inner(${ITEM_COLUMNS})`)
            .eq("user_id", userId)
            .eq("status", "backlog")
            .gt("item.release_date", today);
          return (type ? query.eq("item.media_type", type) : query).order("id").range(from, to);
        }),
    type && type !== "show"
      ? []
      : fetchAll((from, to) =>
          supabase
            .from("library_entries")
            .select(`id, season:seasons!inner(${SEASON_COLUMNS})`)
            .eq("user_id", userId)
            .eq("status", "backlog")
            .gt("season.air_date", today)
            .order("id")
            .range(from, to),
        ),
  ]);

  const entries: RadarEntry[] = [];
  for (const e of itemEntries) {
    if (!e.item?.release_date) continue;
    entries.push({
      entryId: e.id,
      itemId: e.item.id,
      title: e.item.title,
      mediaType: e.item.media_type,
      bookVersion: e.book_version,
      imageUrl: imageUrl(e.item.provider, e.item.image_ref),
      releaseDate: e.item.release_date,
      seasonNumber: null,
    });
  }
  for (const e of seasonEntries) {
    if (!e.season?.air_date) continue;
    entries.push({
      entryId: e.id,
      itemId: e.season.show.id,
      title: e.season.show.title,
      mediaType: "show",
      imageUrl: imageUrl(e.season.show.provider, e.season.show.image_ref),
      releaseDate: e.season.air_date,
      seasonNumber: e.season.season_number,
    });
  }
  return upcoming(entries, today);
}

/** The latest finished entries; with a `type`, only that type's (a season is TV). */
export async function getRecentlyFinished(supabase: Client, userId: string, type?: QueueType): Promise<FinishedEntry[]> {
  const query = supabase
    .from("library_entries")
    .select(`id, finished_at, book_version, item:items(${ITEM_COLUMNS}), season:seasons(${SEASON_COLUMNS})`)
    .eq("user_id", userId)
    .eq("status", "finished")
    .not("finished_at", "is", null);
  // TV is the seasons plus own TV entries, the TV queue's rule (up-next.ts).
  const { data, error } = await (type === "show"
    ? query.or("season_id.not.is.null,item_media_type.eq.show")
    : type
      ? query.eq("item_media_type", type)
      : query
  )
    .order("finished_at", { ascending: false })
    .order("id")
    .limit(RECENTLY_FINISHED_LIMIT);
  if (error) throw error;

  return data.flatMap((e): FinishedEntry[] => {
    if (!e.finished_at) return [];
    if (e.item) {
      return [
        {
          entryId: e.id,
          itemId: e.item.id,
          title: e.item.title,
          mediaType: e.item.media_type,
          bookVersion: e.book_version,
          imageUrl: imageUrl(e.item.provider, e.item.image_ref),
          seasonNumber: null,
          finishedAt: e.finished_at,
        },
      ];
    }
    if (e.season) {
      return [
        {
          entryId: e.id,
          itemId: e.season.show.id,
          title: e.season.show.title,
          mediaType: "show",
          bookVersion: null,
          imageUrl: imageUrl(e.season.show.provider, e.season.show.image_ref),
          seasonNumber: e.season.season_number,
          finishedAt: e.finished_at,
        },
      ];
    }
    return [];
  });
}

/**
 * Seasons of the user's followed shows that they haven't added (see
 * `pickNewSeasons`). Reads the user's own season entries and exclusions
 * (filtered on `user_id`, INV-001), then the catalogue's seasons of those shows.
 */
export async function getNewSeasons(supabase: Client, userId: string, today: string): Promise<CatalogueSeason[]> {
  const [entries, exclusions] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("library_entries")
        .select("id, status, season:seasons!inner(show_id, season_number)")
        .eq("user_id", userId)
        .not("season_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase.from("progress_exclusions").select("season_id").eq("user_id", userId).order("season_id").range(from, to),
    ),
  ]);
  const tracked: TrackedSeason[] = entries.flatMap((e) =>
    e.season ? [{ showId: e.season.show_id, seasonNumber: e.season.season_number, status: e.status }] : [],
  );
  if (!tracked.length) return [];

  // Followed shows only: one with a season that isn't Dropped (pickNewSeasons applies the same rule).
  const followedIds = [...new Set(tracked.filter((t) => t.status !== "dropped").map((t) => t.showId))];
  if (!followedIds.length) return [];

  const rows = await fetchAllIn(followedIds, (chunk, from, to) =>
    supabase
      .from("seasons")
      .select("id, show_id, season_number, air_date, show:items!inner(title, provider, image_ref, provider_data_purged_at)")
      .in("show_id", chunk)
      .order("id")
      .range(from, to),
  );
  // A purged show has no air dates, so its higher seasons would all read "Date not announced".
  const catalogue: CatalogueSeason[] = rows.filter((s) => s.show.provider_data_purged_at === null).map((s) => ({
    seasonId: s.id,
    showId: s.show_id,
    showTitle: s.show.title,
    imageUrl: imageUrl(s.show.provider, s.show.image_ref),
    seasonNumber: s.season_number,
    airDate: s.air_date,
  }));
  return pickNewSeasons(tracked, new Set(exclusions.map((x) => x.season_id)), catalogue, today);
}
