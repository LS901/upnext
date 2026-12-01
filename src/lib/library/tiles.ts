import { seasonName } from "@/app/search/season-label";
import type { ItemRow, LibraryView } from "./queries";
import type { EntryStatus } from "./status";
import type { QueueType } from "./up-next-order";

/** One poster in the My library grid: a movie, game, book or own entry, or a whole show. */
export type LibraryTile = {
  /** The show's item id for a show. */
  itemId: string;
  title: string;
  mediaType: QueueType;
  imageUrl: string | null;
  /** The most active of its entries: in_progress > paused > backlog > finished > dropped. */
  status: EntryStatus;
  inProgress: boolean;
  /** Show: "Season 2" or "3 seasons"; book: "Audiobook" or "Print and audiobook"; else null. */
  caption: string | null;
};

const ACTIVITY: readonly EntryStatus[] = ["in_progress", "paused", "backlog", "finished", "dropped"];

type Acc = {
  itemId: string;
  title: string;
  mediaType: QueueType;
  imageUrl: string | null;
  statuses: EntryStatus[];
  seasons: number[];
  versions: Set<"print" | "audio">;
};

/**
 * One tile per item: a show gathers all its seasons (queued and started), a
 * book its print and audio entries; an own TV entry is its own tile. Takes the
 * view already filtered to a tab. In progress tiles first, then the rest, each by title.
 */
export function libraryTiles(view: LibraryView): LibraryTile[] {
  const tiles = new Map<string, Acc>();
  const at = (key: string, make: () => Omit<Acc, "statuses" | "seasons" | "versions">): Acc => {
    let t = tiles.get(key);
    if (!t) {
      t = { ...make(), statuses: [], seasons: [], versions: new Set() };
      tiles.set(key, t);
    }
    return t;
  };
  const addItem = (row: ItemRow) => {
    const t = at(row.itemId, () => ({ itemId: row.itemId, title: row.title, mediaType: row.mediaType, imageUrl: row.imageUrl }));
    t.statuses.push(row.status);
    if (row.version) t.versions.add(row.version);
  };

  for (const rows of Object.values(view.upNext)) {
    for (const row of rows) {
      if (row.kind === "item") addItem(row);
      else {
        const t = at(row.showId, () => ({ itemId: row.showId, title: row.showTitle, mediaType: "show", imageUrl: row.imageUrl }));
        t.statuses.push(row.status);
        t.seasons.push(row.number);
      }
    }
  }
  for (const group of view.groups) {
    for (const row of group.rows) {
      if (row.kind === "item") addItem(row);
      else if (row.kind === "series") row.books.forEach(addItem);
      else {
        const t = at(row.showId, () => ({ itemId: row.showId, title: row.title, mediaType: "show", imageUrl: row.imageUrl }));
        for (const s of row.seasons) {
          t.statuses.push(s.status);
          t.seasons.push(s.number);
        }
      }
    }
  }

  const caption = (t: Acc): string | null => {
    if (t.mediaType === "show" && t.seasons.length) {
      return t.seasons.length === 1 ? seasonName(t.seasons[0]) : `${t.seasons.length} seasons`;
    }
    if (t.mediaType === "book") {
      if (t.versions.has("audio")) return t.versions.has("print") ? "Print and audiobook" : "Audiobook";
    }
    return null;
  };
  const list = [...tiles.values()].map((t): LibraryTile => {
    const status = ACTIVITY.find((s) => t.statuses.includes(s)) ?? "backlog";
    return {
      itemId: t.itemId,
      title: t.title,
      mediaType: t.mediaType,
      imageUrl: t.imageUrl,
      status,
      inProgress: status === "in_progress",
      caption: caption(t),
    };
  });
  const byTitle = (a: LibraryTile, b: LibraryTile) => a.title.localeCompare(b.title);
  return [...list.filter((t) => t.inProgress).sort(byTitle), ...list.filter((t) => !t.inProgress).sort(byTitle)];
}
