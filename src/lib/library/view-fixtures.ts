// Hand-built library rows for the tiles and panel tests (invented titles only).
import type { ItemRow, LibraryView, QueuedSeasonRow, SeasonRow, SeriesRow, ShowRow } from "./queries";

export const item = (itemId: string, over: Partial<ItemRow> = {}): ItemRow => ({
  kind: "item",
  entryId: `e-${itemId}`,
  itemId,
  status: "backlog",
  startedAt: null,
  playCount: 0,
  mediaType: "movie",
  version: null,
  title: itemId,
  imageUrl: null,
  minutes: null,
  pages: null,
  narrators: null,
  lengthNote: null,
  genres: [],
  providerName: "tmdb",
  score: null,
  scoreCount: null,
  ...over,
});

export const season = (number: number, over: Partial<SeasonRow> = {}): SeasonRow => ({
  entryId: `se-${number}`,
  status: "in_progress",
  startedAt: null,
  playCount: 0,
  number,
  episodeCount: 8,
  airDate: "2022-05-01",
  runtimeMinutes: null,
  ...over,
});

export const show = (showId: string, seasons: SeasonRow[], over: Partial<ShowRow> = {}): ShowRow => ({
  kind: "show",
  showId,
  title: showId,
  imageUrl: null,
  genres: [],
  progress: { finished: 0, total: 4 },
  seasons,
  allSeasons: [],
  score: null,
  scoreCount: null,
  ...over,
});

export const queuedSeason = (showId: string, number: number, over: Partial<QueuedSeasonRow> = {}): QueuedSeasonRow => ({
  ...season(number, { status: "backlog" }),
  kind: "season",
  showId,
  showTitle: showId,
  imageUrl: null,
  genres: [],
  score: null,
  scoreCount: null,
  ...over,
});

export const series = (seriesId: string, books: SeriesRow["books"], over: Partial<SeriesRow> = {}): SeriesRow => ({
  kind: "series",
  seriesId,
  title: seriesId,
  progress: { read: 0, total: 0 },
  books,
  allBooks: [],
  score: null,
  scoreCount: null,
  ...over,
});

export const emptyView = (): LibraryView => ({ upNext: { movie: [], show: [], game: [], book: [], other: [] }, groups: [] });
