export type Provider = "tmdb" | "igdb" | "hardcover" | "manual";
export type MediaType = "movie" | "show" | "game" | "book" | "other";

export type SearchResult = {
  provider: Provider;
  providerId: string;
  mediaType: MediaType;
  title: string;
  year: number | null;
  imageUrl: string | null;
  /** Books only: the book has an audio edition. */
  hasAudiobook?: boolean;
};

export type SeasonDetails = {
  number: number;
  title: string | null;
  episodeCount: number | null;
  runtimeMinutes: number | null;
  /** ISO date (YYYY-MM-DD) */
  airDate: string | null;
  /** The season's own request failed, so runtimeMinutes is unknown rather than null-by-data. */
  runtimeUnavailable: boolean;
  /** The season's synopsis from its own request; null when unknown or the request failed. */
  overview: string | null;
};

/** A season as the show summary lists it: enough for the season picker. */
export type SeasonSummary = Pick<SeasonDetails, "number" | "episodeCount" | "airDate">;

export type ShowSeasons = { title: string; seasons: SeasonSummary[] };

export type TimeToBeat = {
  hastilyS: number | null;
  normallyS: number | null;
  completelyS: number | null;
  count: number | null;
};

export type BookDetails = {
  pageCount: number | null;
  audioMinutes: number | null;
  hasAudiobook: boolean;
  narrators: string[];
  series: {
    providerId: string;
    name: string;
    primaryBooksCount: number | null;
    isCompleted: boolean | null;
    position: number | null;
    positionLabel: string | null;
  } | null;
};

/** What one region offers: provider ids (TMDB's) per way of watching, and TMDB's JustWatch link. */
export type RegionAvailability = {
  link: string | null;
  flatrate: number[];
  free: number[];
  ads: number[];
  rent: number[];
  buy: number[];
};

/** Key: ISO 3166-1 alpha-2, upper case. */
export type WatchProviders = Record<string, RegionAvailability>;

/** A streaming service from the provider catalogue; `priorities` is its display order per region. */
export type WatchProvider = { id: number; name: string; logoPath: string | null; priorities: Record<string, number> };

/** Synopses are trimmed and cut to this many characters. */
export const OVERVIEW_MAX = 2000;

/** Provider text as an overview: trimmed, cut to OVERVIEW_MAX, and empty is null. */
export function cleanOverview(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const text = v.trim().slice(0, OVERVIEW_MAX).trim();
  return text === "" ? null : text;
}

export type ItemDetails = {
  provider: Provider;
  mediaType: MediaType;
  providerId: string;
  title: string;
  imageRef: string | null;
  releaseDate: string | null;
  runtimeMinutes: number | null;
  score: number | null;
  scoreCount: number | null;
  timeToBeat: TimeToBeat | null;
  /** The time-to-beat request failed, so timeToBeat is unknown rather than absent (always false for TMDB). */
  timeToBeatUnavailable: boolean;
  seasons: SeasonDetails[] | null;
  /** Books only; null for every other media type. */
  book: BookDetails | null;
  /** The provider's genre names, most relevant first as the provider gives them; none is []. */
  genres: string[];
  /** The provider's synopsis (TMDB overview, IGDB summary); null for books and when unknown. */
  overview: string | null;
  /** Where to watch, by region; null for games and books and when TMDB has none. */
  watchProviders: WatchProviders | null;
};

/** A provider genre: its id (the provider's own, as text) and its name. */
export type Genre = { id: string; name: string };

export class ProviderError extends Error {
  provider: Provider;
  status: number | null;

  constructor(provider: Provider, status: number | null, message?: string) {
    super(message ?? `${provider} request failed${status ? ` (${status})` : ""}`);
    this.name = "ProviderError";
    this.provider = provider;
    this.status = status;
  }
}
