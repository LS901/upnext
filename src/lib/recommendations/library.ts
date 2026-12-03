import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { itemKey, type ItemKey } from "@/lib/library/in-library";
import type { EntryStatus } from "@/lib/library/status";
import type { SearchResult } from "@/lib/providers/types";
import type { Database } from "@/lib/supabase/database.types";
import { fetchAll, fetchAllIn } from "@/lib/supabase/fetch-all";
import type { GenreEntry, GenrePin, RecType } from "./genres";

type Client = SupabaseClient<Database>;

/**
 * The genres of the user's library, one entry per item: a show once however
 * many of its seasons are tracked, a book once for print and audio. An item
 * counts as In progress when any entry of it is, and as Dropped only when every entry of it is. Pass the user's own client;
 * it can read other users' public entries, so the query is filtered to `userId`.
 */
export async function getGenreEntries(supabase: Client, userId: string): Promise<GenreEntry[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from("library_entries")
      .select("status, item:items(id, media_type, genres), season:seasons(show:items(id, media_type, genres))")
      .eq("user_id", userId)
      .order("id")
      .range(from, to),
  );

  const byItem = new Map<string, { entry: GenreEntry; statuses: Set<EntryStatus> }>();
  for (const row of rows) {
    const item = row.item ?? row.season?.show;
    if (!item) continue;
    let found = byItem.get(item.id);
    if (!found) {
      found = { entry: { mediaType: item.media_type, genres: item.genres, status: row.status }, statuses: new Set() };
      byItem.set(item.id, found);
    }
    found.statuses.add(row.status);
  }
  return [...byItem.values()].map(({ entry, statuses }) => {
    // In progress wins (Home's rows start from it), e.g. a show with one season started.
    const kept = statuses.has("in_progress") ? "in_progress" : [...statuses].find((s) => s !== "dropped");
    return { ...entry, status: kept ?? "dropped" };
  });
}

/**
 * Which of these suggestions the user has dismissed ("Not interested"), as
 * item keys. Filtered to `userId` like every user query; the ids go to our own
 * database only, never a provider (INV-006).
 */
export async function dismissedAmong(supabase: Client, userId: string, suggestions: readonly SearchResult[]): Promise<Set<ItemKey>> {
  const ids = [...new Set(suggestions.map((s) => s.providerId))];
  if (!ids.length) return new Set();
  const rows = await fetchAllIn(ids, (chunk, from, to) =>
    supabase
      .from("dismissed_suggestions")
      .select("provider, media_type, provider_id")
      .eq("user_id", userId)
      .in("provider_id", chunk)
      .order("provider_id")
      .order("provider")
      .order("media_type")
      .range(from, to),
  );
  return new Set(rows.map((r) => itemKey(r.provider, r.media_type, r.provider_id)));
}

/** The user's genre pins, in the order pinned. Filtered to `userId` like every user query. */
export async function getPins(supabase: Client, userId: string): Promise<GenrePin[]> {
  const { data, error } = await supabase
    .from("user_genre_pins")
    .select("media_type, genre")
    .eq("user_id", userId)
    .order("created_at")
    .order("genre");
  if (error) throw error;
  return data.flatMap((p) => (p.media_type === "other" ? [] : [{ mediaType: p.media_type as RecType, genre: p.genre }]));
}
