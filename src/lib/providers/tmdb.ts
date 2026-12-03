import "server-only";
import {
  ProviderError,
  cleanOverview,
  type RegionAvailability,
  type WatchProviders,
  type Genre,
  type ItemDetails,
  type SearchResult,
  type SeasonDetails,
  type SeasonSummary,
  type WatchProvider,
  type ShowSeasons,
} from "./types";

/** Every TMDB request gives up after this long, so a slow TMDB never hangs a page. */
const REQUEST_TIMEOUT_MS = 5000;

const DEFAULT_BASE_URL = "https://api.themoviedb.org/3";

type Json = Record<string, unknown>;

async function tmdbGet(path: string, params?: Record<string, string>): Promise<Json> {
  const base = (process.env.TMDB_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const url = new URL(`${base}${path}`);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);

  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${process.env.TMDB_API_READ_ACCESS_TOKEN ?? ""}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal,
    });
  } catch {
    // A timeout or abort, like a network failure, has no status.
    throw new ProviderError("tmdb", null, signal.aborted ? "tmdb request timed out" : "tmdb request failed (network)");
  }
  if (!res.ok) throw new ProviderError("tmdb", res.status);
  try {
    return (await res.json()) as Json;
  } catch {
    // The timeout also covers reading the body.
    if (signal.aborted) throw new ProviderError("tmdb", null, "tmdb request timed out");
    throw new ProviderError("tmdb", res.status, "tmdb returned invalid JSON");
  }
}

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v : null;

const int = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null;

/** A positive runtime in minutes; TMDB uses 0 or null for unknown. */
const minutes = (v: unknown): number | null => {
  const n = int(v);
  return n !== null && n > 0 ? n : null;
};

/** TMDB vote_average (0-10) to 0-100, 2 decimals; anything out of range is null. */
function normaliseScore(voteAverage: unknown, voteCount: unknown): number | null {
  if (typeof voteAverage !== "number" || !Number.isFinite(voteAverage)) return null;
  const count = int(voteCount);
  if (!count || count <= 0) return null; // no votes: unknown, not 0
  const score = Math.round(voteAverage * 10 * 100) / 100;
  return score >= 0 && score <= 100 ? score : null;
}

function yearOf(date: string | null): number | null {
  const m = date?.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

export function tmdbImageUrl(path: string | null, size = "w342"): string | null {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
}

/** A search or discover result; a movie has a title and release date, a show a name and first air date. */
function toResult(r: Json, mediaType: "movie" | "show"): SearchResult | null {
  const isMovie = mediaType === "movie";
  const title = str(isMovie ? r.title : r.name);
  if (title === null || r.id == null) return null;
  return {
    provider: "tmdb",
    providerId: String(r.id),
    mediaType,
    title,
    year: yearOf(str(isMovie ? r.release_date : r.first_air_date)),
    imageUrl: tmdbImageUrl(str(r.poster_path)),
  };
}

const resultsOf = (body: Json): Json[] => (Array.isArray(body.results) ? (body.results as Json[]) : []);

export async function searchTmdb(query: string): Promise<SearchResult[]> {
  const body = await tmdbGet("/search/multi", { query, include_adult: "false" });
  const out: SearchResult[] = [];
  for (const r of resultsOf(body)) {
    if (r.media_type !== "movie" && r.media_type !== "tv") continue;
    const result = toResult(r, r.media_type === "movie" ? "movie" : "show");
    if (result) out.push(result);
  }
  return out;
}

/** The genre names of a movie or show, once each, in TMDB's order; unnamed ones are dropped. */
function genreNames(v: unknown): string[] {
  const list = Array.isArray(v) ? (v as Json[]) : [];
  return [...new Set(list.map((g) => str(g?.name)).filter((n): n is string => n !== null))];
}

/** TMDB's genre list for movies or for TV (the two lists differ). */
export async function getTmdbGenres(mediaType: "movie" | "show"): Promise<Genre[]> {
  const body = await tmdbGet(`/genre/${mediaType === "movie" ? "movie" : "tv"}/list`);
  const list = Array.isArray(body.genres) ? (body.genres as Json[]) : [];
  return list.flatMap((g) => {
    const id = int(g?.id);
    const name = str(g?.name);
    return id !== null && name !== null ? [{ id: String(id), name }] : [];
  });
}

/**
 * The most popular movies or shows in one genre: one page of at most 20, the
 * first by default. The request carries only the genre id and the page (INV-006).
 */
export async function discoverTmdb(mediaType: "movie" | "show", genreId: string, page = 1): Promise<SearchResult[]> {
  const body = await tmdbGet(`/discover/${mediaType === "movie" ? "movie" : "tv"}`, {
    with_genres: genreId,
    sort_by: "popularity.desc",
    include_adult: "false",
    page: String(page),
  });
  return resultsOf(body).flatMap((r) => toResult(r, mediaType) ?? []);
}

const MAX_SEASON_REQUESTS = 5;

type ListedSeason = { entry: Json; number: number };

/**
 * A show's `seasons` list, one entry per season number (the first wins). An
 * entry with no number is dropped rather than read as season 0 (Specials).
 */
function listedSeasons(d: Json): ListedSeason[] {
  const list = Array.isArray(d.seasons) ? (d.seasons as Json[]) : [];
  const seen = new Set<number>();
  const out: ListedSeason[] = [];
  for (const entry of list) {
    const number = int(entry.season_number);
    if (number === null || seen.has(number)) continue;
    seen.add(number);
    out.push({ entry, number });
  }
  return out;
}

const WAYS = ["flatrate", "free", "ads", "rent", "buy"] as const;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * TMDB's `watch/providers` results, keeping only what is well formed: upper-case
 * two-letter regions that are objects, whole-number provider ids once each, and a
 * string link. A region left with no provider is dropped; none left is null.
 */
export function trimWatchProviders(raw: unknown): WatchProviders | null {
  if (!isObject(raw)) return null;
  const out: WatchProviders = {};
  for (const [region, value] of Object.entries(raw)) {
    if (!/^[A-Z]{2}$/.test(region) || !isObject(value)) continue;
    const availability: RegionAvailability = {
      link: str(value.link),
      flatrate: [],
      free: [],
      ads: [],
      rent: [],
      buy: [],
    };
    for (const way of WAYS) {
      const list = Array.isArray(value[way]) ? (value[way] as unknown[]) : [];
      const ids = list.map((p) => (isObject(p) ? p.provider_id : null));
      availability[way] = [...new Set(ids.filter((id): id is number => typeof id === "number" && Number.isInteger(id)))];
    }
    if (WAYS.some((way) => availability[way].length > 0)) out[region] = availability;
  }
  return Object.keys(out).length ? out : null;
}

/** The fields read from an entry in a show's `seasons` list; never its overview (INV-004). */
function seasonSummary({ entry: s, number }: ListedSeason): SeasonSummary {
  return { number, episodeCount: int(s.episode_count), airDate: str(s.air_date) };
}

async function getSeason(tvId: string, listed: ListedSeason): Promise<SeasonDetails> {
  const s = listed.entry;
  const { number, episodeCount, airDate } = seasonSummary(listed);
  const season = { number, title: str(s.name), episodeCount, airDate };
  // Episode runtimes and the season's own overview are read; episode titles
  // and overviews are ignored. A failed season request (404, 429, 5xx) costs
  // that season its runtime and overview, not the whole show.
  let detail: Json;
  try {
    detail = await tmdbGet(`/tv/${encodeURIComponent(tvId)}/season/${number}`);
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    return { ...season, runtimeMinutes: null, runtimeUnavailable: true, overview: null };
  }
  const episodes = Array.isArray(detail.episodes) ? (detail.episodes as Json[]) : [];
  const runtimes = episodes.map((e) => minutes(e.runtime)).filter((r): r is number => r !== null);
  return {
    ...season,
    runtimeMinutes: runtimes.length ? runtimes.reduce((a, b) => a + b, 0) : null,
    runtimeUnavailable: false,
    overview: cleanOverview(detail.overview),
  };
}

/** Maps every item with at most `limit` calls in flight, keeping the order. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * A show's title and season list from its summary alone: one request, no
 * season details, so no runtimes and no overviews (INV-004: the picker never
 * shows a synopsis; only the import reads them, and the panel hides them).
 */
export async function getTmdbShowSeasons(id: string): Promise<ShowSeasons> {
  const d = await tmdbGet(`/tv/${encodeURIComponent(id)}`);
  const title = str(d.name);
  if (title === null) throw new ProviderError("tmdb", null, "tmdb details had no title");
  return { title, seasons: listedSeasons(d).map(seasonSummary) };
}

export async function getTmdbDetails(
  mediaType: "movie" | "show",
  id: string,
): Promise<ItemDetails> {
  const isMovie = mediaType === "movie";
  const d = await tmdbGet(`/${isMovie ? "movie" : "tv"}/${encodeURIComponent(id)}`, {
    append_to_response: "watch/providers",
  });
  const title = str(isMovie ? d.title : d.name);
  if (title === null) throw new ProviderError("tmdb", null, "tmdb details had no title");

  let seasons: SeasonDetails[] | null = null;
  if (!isMovie) {
    seasons = await mapLimited(listedSeasons(d), MAX_SEASON_REQUESTS, (s) => getSeason(id, s));
  }

  return {
    provider: "tmdb",
    mediaType,
    providerId: id,
    title,
    imageRef: str(d.poster_path),
    releaseDate: str(isMovie ? d.release_date : d.first_air_date),
    runtimeMinutes: isMovie ? minutes(d.runtime) : null,
    score: normaliseScore(d.vote_average, d.vote_count),
    scoreCount: minutes(d.vote_count), // positive count, else unknown (null)
    timeToBeat: null,
    timeToBeatUnavailable: false,
    seasons,
    book: null,
    genres: genreNames(d.genres),
    overview: cleanOverview(d.overview),
    watchProviders: trimWatchProviders(isObject(d["watch/providers"]) ? d["watch/providers"].results : null),
  };
}

/**
 * TMDB's worldwide streaming-service catalogue for movies or TV: each service
 * with its display order per region. The request has no parameters, so it
 * carries nothing about the user, not even a region (INV-006). Malformed
 * entries are dropped.
 */
export async function fetchTmdbWatchProviders(kind: "movie" | "tv"): Promise<WatchProvider[]> {
  const body = await tmdbGet(`/watch/providers/${kind}`);
  const list = Array.isArray(body.results) ? (body.results as Json[]) : [];
  return list.flatMap((r) => {
    const id = typeof r?.provider_id === "number" && Number.isInteger(r.provider_id) ? r.provider_id : null;
    const name = str(r?.provider_name);
    if (id === null || name === null) return [];
    const raw = r.display_priorities;
    const priorities: Record<string, number> = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [region, n] of Object.entries(raw)) {
        if (/^[A-Z]{2}$/.test(region) && typeof n === "number" && Number.isFinite(n)) priorities[region] = n;
      }
    }
    return [{ id, name, logoPath: str(r.logo_path), priorities }];
  });
}
