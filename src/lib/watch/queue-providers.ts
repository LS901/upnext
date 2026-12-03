import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WatchProviders } from "@/lib/providers/types";
import type { Database } from "@/lib/supabase/database.types";
import { fetchAllIn } from "@/lib/supabase/fetch-all";

/** Where each item can be watched (null when unknown), for the filter. Catalogue data, not user data. */
export async function getQueueProviders(
  supabase: SupabaseClient<Database>,
  itemIds: string[],
): Promise<Map<string, WatchProviders | null>> {
  const rows = await fetchAllIn(itemIds, (chunk, from, to) =>
    supabase.from("items").select("id, watch_providers").in("id", chunk).order("id").range(from, to),
  );
  return new Map(rows.map((r) => [r.id, (r.watch_providers as WatchProviders | null) ?? null]));
}
