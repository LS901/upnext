import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { WatchProviders } from "@/lib/providers/types";

export type ItemExtras = {
  overview: string | null;
  watchProviders: WatchProviders | null;
  /** Season number to synopsis; seasons without one are absent. */
  seasonOverviews: Map<number, string>;
};

/**
 * The catalogue's synopsis, where-to-watch data and season synopses for one
 * item. Both tables are catalogue rows; the panel has already 404ed anything
 * the user doesn't track. Callers must not show a season synopsis unless
 * `synopsisShown` allows it (INV-004).
 */
export async function getItemExtras(supabase: SupabaseClient<Database>, itemId: string): Promise<ItemExtras> {
  const [item, seasons] = await Promise.all([
    supabase.from("items").select("overview, watch_providers").eq("id", itemId).maybeSingle(),
    supabase.from("seasons").select("season_number, overview").eq("show_id", itemId),
  ]);
  if (item.error) throw item.error;
  if (seasons.error) throw seasons.error;
  const seasonOverviews = new Map<number, string>();
  for (const s of seasons.data ?? []) if (s.overview) seasonOverviews.set(s.season_number, s.overview);
  return {
    overview: item.data?.overview ?? null,
    watchProviders: (item.data?.watch_providers as WatchProviders | null) ?? null,
    seasonOverviews,
  };
}
