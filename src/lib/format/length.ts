import type { ItemRow } from "@/lib/library/queries";
import { formatPages } from "./book";
import { formatDuration } from "./duration";

/**
 * The length part of an item's meta line, the text My library shows for it:
 * "Time to finish: 2 h 5 min" (movie), "Time to beat: 12 h (story)" (game),
 * "320 pages" or "11 h 20 min" (a book, by the entry's version), or the length
 * the user typed for an own entry. Null when there is none to show.
 */
export function itemLength(
  item: Pick<ItemRow, "mediaType" | "providerName" | "version" | "minutes" | "pages" | "lengthNote">,
): string | null {
  if (item.providerName === "manual" || item.mediaType === "other") return item.lengthNote || null;
  if (item.mediaType === "book") {
    if (item.version === "audio") return item.minutes !== null ? formatDuration(item.minutes) : null;
    return item.pages !== null ? formatPages(item.pages) : null;
  }
  if (item.mediaType === "game") return `Time to beat: ${formatDuration(item.minutes)} (story)`;
  return `Time to finish: ${formatDuration(item.minutes)}`;
}
