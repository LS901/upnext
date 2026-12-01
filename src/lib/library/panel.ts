import { seasonName } from "@/app/search/season-label";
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
};

export type ItemPanel = {
  itemId: string;
  title: string;
  mediaType: QueueType;
  imageUrl: string | null;
  manual: boolean;
  genres: string[];
  score: number | null;
  scoreCount: number | null;
  providerName: Provider;
  length: string | null;
  /** Seasons by number; print before audio. */
  entries: PanelEntry[];
  /** "2 of 4 seasons finished", "3 of 7 read"; null with no ShowRow/SeriesRow, or a total of 0. */
  progress: { done: number; total: number; label: string } | null;
  counting: { kind: "season" | "book"; ownerId: string; items: { id: string; label: string; counted: boolean }[] } | null;
};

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
    manual: first.providerName === "manual",
    genres: first.genres,
    score: first.score,
    scoreCount: first.scoreCount,
    providerName: first.providerName,
    length: lengths.length ? lengths.join(" · ") : null,
    entries: sorted.map((r) => ({
      entryId: r.entryId,
      status: r.status,
      playCount: r.playCount,
      startedAt: r.startedAt,
      label: label(r),
      version: r.version,
      narrators: r.narrators,
      again: playAgainLabel(r.mediaType, r.version),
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
    manual: false,
    genres: head.genres,
    score: head.score,
    scoreCount: head.scoreCount,
    providerName: "tmdb", // a show with seasons is always a TMDB one
    length: null,
    entries: seasons.map((s) => ({
      entryId: s.entryId,
      status: s.status,
      playCount: s.playCount,
      startedAt: s.startedAt,
      label: seasonName(s.number),
      version: null,
      narrators: null,
      again: playAgainLabel("show", null),
    })),
    progress: show && total > 0 ? { done: finished, total, label: `${finished} of ${total} seasons finished` } : null,
    counting: show
      ? { kind: "season", ownerId: showId, items: show.allSeasons.map((s) => ({ id: s.seasonId, label: s.label, counted: !s.excluded })) }
      : null,
  };
}
