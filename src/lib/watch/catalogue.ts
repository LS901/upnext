import "server-only";
import { cacheLife } from "next/cache";
import { logProviderFailure } from "@/app/search/shared";
import { fetchTmdbWatchProviders } from "@/lib/providers/tmdb";
import { ProviderError, type WatchProvider } from "@/lib/providers/types";

type Outcome = { ok: true; value: WatchProvider[] } | { ok: false; status: number | null };

/**
 * One catalogue of streaming services (movies and TV merged by id), cached for
 * days. No arguments, so the cache is never keyed on a user (INV-006). A
 * failure is returned, not thrown (an error crossing a cache boundary loses its
 * class), and kept for seconds only.
 */
async function cachedCatalogue(): Promise<Outcome> {
  "use cache";
  let out: Outcome;
  try {
    const [movie, tv] = await Promise.all([fetchTmdbWatchProviders("movie"), fetchTmdbWatchProviders("tv")]);
    const byId = new Map<number, WatchProvider>();
    for (const p of [...movie, ...tv]) {
      const seen = byId.get(p.id);
      byId.set(p.id, seen ? { ...seen, priorities: { ...p.priorities, ...seen.priorities } } : p);
    }
    out = { ok: true, value: [...byId.values()] };
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    out = { ok: false, status: err.status };
  }
  if (out.ok) cacheLife("days");
  else cacheLife("seconds");
  return out;
}

/** Every streaming service TMDB lists, with its display order per region; null when TMDB can't be reached. */
export async function getWatchCatalogue(): Promise<WatchProvider[] | null> {
  const out = await cachedCatalogue();
  if (out.ok) return out.value;
  logProviderFailure(new ProviderError("tmdb", out.status));
  return null;
}
