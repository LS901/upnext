import { seasonFacts, seasonName } from "@/app/search/season-label";
import { formatDuration } from "@/lib/format/duration";
import { itemLength } from "@/lib/format/length";
import { playAgainLabel } from "@/lib/format/plays";
import type { Provider } from "@/lib/providers/types";
import type { ItemRow, LibraryView, QueuedSeasonRow, SeasonRow, SeriesRow, ShowRow } from "./queries";
import type { EntryStatus } from "./status";
import type { QueueType } from "./up-next-order";

export type PanelEntry = {
  entryId: string;
  status: EntryStatus;
  playCount: number;
  startedAt: string | null;
  /** "Season 2", "Audiobook", "Print" (only when the item has both versions), else null. */
  label: string | null;
  /** A book's version; null for everything else. */
  version: "print" | "audio" | null;
  /** An audiobook's narrators ("A, B"), when known. */
  narrators: string | null;
  /** The play-again label rows use ("Watched again", ...). */
  again: string;
  /** A season's number (0 for Specials); null for an item. */
  seasonNumber: number | null;
  /** A season's episodes, air date and runtime; null for an item. Never a synopsis (INV-004). */
  season: Pick<SeasonRow, "episodeCount" | "airDate" | "runtimeMinutes"> | null;
  /** A season's details line, as My library's season rows read ("8 episodes · 2022 · Time to finish: 6 h 40 min"); null for an item. */
  details: string | null;
};

export type ItemPanel = {
  itemId: string;
  title: string;
  mediaType: QueueType;
  imageUrl: string | null;
  /** An own entry for a YouTube video: the video's page on YouTube. Null otherwise. */
  watchUrl: string | null;
  manual: boolean;
  genres: string[];
  score: number | null;
  scoreCount: number | null;
  providerName: Provider;
  /**
   * The item's length; for a show, "Time to finish: …" over its In progress
   * seasons (else its queued ones), from the runtimes known.
   */
  length: string | null;
  /** A book's series name, shown with the series progress; null otherwise. */
  seriesName: string | null;
  /** Seasons by number; print before audio. */
  entries: PanelEntry[];
  /** "2 of 4 seasons finished", "3 of 7 read"; null with no ShowRow/SeriesRow, or a total of 0. */
  progress: { done: number; total: number; label: string } | null;
  counting: { kind: "season" | "book"; ownerId: string; items: { id: string; label: string; counted: boolean }[] } | null;
};

/** Season statuses that count as reached for the synopsis rule (spec section 5). */
export const REACHED_STATUSES: EntryStatus[] = ["in_progress", "paused", "finished", "dropped"];

/**
 * Whether a season's synopsis is safe to show: the first season always, any
 * season the user has reached, and the next one after their furthest (INV-004).
 * Specials (0) show only once reached.
 */
export function synopsisShown(seasonNumber: number, reached: number[]): boolean {
  if (reached.includes(seasonNumber)) return true;
  return seasonNumber >= 1 && seasonNumber <= Math.max(0, ...reached) + 1;
}

/**
 * Everything the item panel shows for one item, combining the Up next queues
 * and the status groups (a show's seasons are spread over both). Null when the
 * user tracks no such item.
 */
export function itemPanel(view: LibraryView, itemId: string): ItemPanel | null {
  const items: ItemRow[] = [];
  const queuedSeasons: QueuedSeasonRow[] = [];
  const shows: ShowRow[] = [];
  let owningSeries: SeriesRow | null = null;

  for (const rows of Object.values(view.upNext)) {
    for (const row of rows) {
      if (row.kind === "item" && row.itemId === itemId) items.push(row);
      else if (row.kind === "season" && row.showId === itemId) queuedSeasons.push(row);
    }
  }
  for (const group of view.groups) {
    for (const row of group.rows) {
      if (row.kind === "item" && row.itemId === itemId) items.push(row);
      else if (row.kind === "show" && row.showId === itemId) shows.push(row);
      else if (row.kind === "series") {
        const books = row.books.filter((b) => b.itemId === itemId);
        if (books.length) {
          items.push(...books);
          owningSeries ??= row;
        }
      }
    }
  }

  if (items.length) return itemEntries(itemId, items, owningSeries);
  if (shows.length || queuedSeasons.length) return showEntries(itemId, shows, queuedSeasons);
  return null;
}

function itemEntries(itemId: string, rows: ItemRow[], series: SeriesRow | null): ItemPanel {
  const sorted = [...rows].sort((a, b) => (a.version === "audio" ? 1 : 0) - (b.version === "audio" ? 1 : 0));
  const first = sorted[0];
  const both = sorted.some((r) => r.version === "print") && sorted.some((r) => r.version === "audio");
  const label = (r: ItemRow) =>
    r.version === "audio" ? "Audiobook" : both && r.version === "print" ? "Print" : null;
  const lengths = sorted.map(itemLength).filter((l): l is string => l !== null);
  const total = series?.progress.total ?? 0;
  return {
    itemId,
    title: first.title,
    mediaType: first.mediaType,
    imageUrl: first.imageUrl,
    watchUrl: first.watchUrl ?? null,
    manual: first.providerName === "manual",
    genres: first.genres,
    score: first.score,
    scoreCount: first.scoreCount,
    providerName: first.providerName,
    length: lengths.length ? lengths.join(" · ") : null,
    seriesName: series?.title ?? null,
    entries: sorted.map((r) => ({
      entryId: r.entryId,
      status: r.status,
      playCount: r.playCount,
      startedAt: r.startedAt,
      label: label(r),
      version: r.version,
      narrators: r.narrators,
      again: playAgainLabel(r.mediaType, r.version),
      seasonNumber: null,
      season: null,
      details: null,
    })),
    progress:
      series && total > 0
        ? { done: series.progress.read, total, label: `${series.progress.read} of ${total} read` }
        : null,
    counting: series
      ? {
          kind: "book",
          ownerId: series.seriesId,
          items: series.allBooks.map((b) => ({ id: b.itemId, label: b.label, counted: !b.excluded })),
        }
      : null,
  };
}

function showEntries(showId: string, shows: ShowRow[], queued: QueuedSeasonRow[]): ItemPanel {
  const seasons: SeasonRow[] = [...shows.flatMap((s) => s.seasons), ...queued].sort((a, b) => a.number - b.number);
  const show = shows[0] ?? null;
  const head = show ?? queued[0];
  const { finished, total } = show?.progress ?? { finished: 0, total: 0 };
  return {
    itemId: showId,
    title: show ? show.title : queued[0].showTitle,
    mediaType: "show",
    imageUrl: head.imageUrl,
    watchUrl: null,
    manual: false,
    genres: head.genres,
    score: head.score,
    scoreCount: head.scoreCount,
    providerName: "tmdb", // a show with seasons is always a TMDB one
    length: showLength(seasons),
    seriesName: null,
    entries: seasons.map((s) => ({
      entryId: s.entryId,
      status: s.status,
      playCount: s.playCount,
      startedAt: s.startedAt,
      label: seasonName(s.number),
      version: null,
      narrators: null,
      again: playAgainLabel("show", null),
      seasonNumber: s.number,
      season: { episodeCount: s.episodeCount, airDate: s.airDate, runtimeMinutes: s.runtimeMinutes },
      details: seasonFacts(s).join(" · "),
    })),
    progress: show && total > 0 ? { done: finished, total, label: `${finished} of ${total} seasons finished` } : null,
    counting: show
      ? { kind: "season", ownerId: showId, items: show.allSeasons.map((s) => ({ id: s.seasonId, label: s.label, counted: !s.excluded })) }
      : null,
  };
}

/**
 * What is left to watch: the runtime of the seasons In progress, or with none,
 * of the queued ones. Seasons with an unknown runtime are left out of the sum;
 * null when none is known.
 */
function showLength(seasons: SeasonRow[]): string | null {
  const active = seasons.filter((s) => s.status === "in_progress");
  const pick = active.length ? active : seasons.filter((s) => s.status === "backlog");
  const known = pick.map((s) => s.runtimeMinutes).filter((m): m is number => m !== null);
  return known.length ? `Time to finish: ${formatDuration(known.reduce((a, b) => a + b, 0))}` : null;
}
