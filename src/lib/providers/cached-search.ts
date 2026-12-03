import "server-only";
import { cacheLife } from "next/cache";
import { searchHardcover } from "./hardcover";
import { searchIgdb } from "./igdb";
import { searchTmdb } from "./tmdb";
import { ProviderError, type Provider, type SearchResult } from "./types";

export type SearchProvider = Exclude<Provider, "manual">;

/**
 * What a cached search returns. A failure is returned, not thrown: an error
 * crossing a cache boundary is serialized and loses its type and status.
 */
export type SearchOutcome =
  | { ok: true; results: SearchResult[] }
  | { ok: false; provider: SearchProvider; status: number | null };

const SEARCHES: Record<SearchProvider, (q: string) => Promise<SearchResult[]>> = {
  tmdb: searchTmdb,
  igdb: searchIgdb,
  hardcover: searchHardcover,
};

/** Results are kept for 5 minutes and dropped after 10. */
const FIVE_MINUTES = { revalidate: 5 * 60, expire: 10 * 60 };

/**
 * A failure is gone within 2 seconds. Not the "seconds" profile: a shared
 * (remote) store may serve an entry until it expires, and that profile's
 * expiry is a minute, which would show a retry the same failure again.
 */
const TWO_SECONDS = { stale: 30, revalidate: 1, expire: 2 };

/**
 * One provider's results for one search, cached by the provider and the
 * search text alone: never the user, so one user's entry is anyone's and
 * nothing about the user reaches a provider (INV-006). Whether a result is in
 * the user's library is worked out after, outside the cache.
 *
 * The page after Add (and Back, or the same search typed again) is then
 * served from here instead of asking TMDB, IGDB and Hardcover again, which
 * also spares Hardcover's one-request-a-second queue. A failure is kept for
 * 2 seconds at most, so a retry asks again.
 *
 * Remote, not in-memory: on Vercel each function instance has its own memory,
 * so the page after Add could land on an instance that never saw the search.
 * The remote handler (Vercel's runtime cache) is shared by every instance;
 * with none configured (local dev, e2e) Next uses its in-memory one.
 */
export async function cachedSearch(provider: SearchProvider, q: string): Promise<SearchOutcome> {
  "use cache: remote";
  try {
    const results = await SEARCHES[provider](q);
    cacheLife(FIVE_MINUTES);
    return { ok: true, results };
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    cacheLife(TWO_SECONDS);
    return { ok: false, provider, status: err.status };
  }
}
