import type { EntryStatus } from "./status";

export const NEW_SEASONS_LIMIT = 8;
export const NEW_SEASON_RECENT_DAYS = 90;

export type TrackedSeason = { showId: string; seasonNumber: number; status: EntryStatus };
export type CatalogueSeason = {
  seasonId: string;
  showId: string;
  showTitle: string;
  imageUrl: string | null;
  seasonNumber: number;
  airDate: string | null;
};

const DAY_MS = 86_400_000;

/**
 * Seasons of shows the user follows that they haven't added: a season numbered
 * above the highest they track (any status), not Specials, not skipped, that
 * airs in the future, has no date yet, or aired in the last 90 days. A show is
 * followed while at least one of its tracked seasons isn't Dropped. Order: aired
 * newest first, then upcoming soonest, then undated; at most 8. `today` is a UTC
 * YYYY-MM-DD string.
 */
export function pickNewSeasons(
  tracked: TrackedSeason[],
  excludedSeasonIds: Set<string>,
  catalogue: CatalogueSeason[],
  today: string,
): CatalogueSeason[] {
  const highest = new Map<string, number>();
  const followed = new Set<string>();
  for (const t of tracked) {
    highest.set(t.showId, Math.max(highest.get(t.showId) ?? -1, t.seasonNumber));
    if (t.status !== "dropped") followed.add(t.showId);
  }

  const todayMs = Date.parse(today);
  const rank = (s: CatalogueSeason) => (s.airDate === null ? 2 : s.airDate <= today ? 0 : 1);
  return catalogue
    .filter((s) => {
      if (!followed.has(s.showId) || s.seasonNumber < 1 || excludedSeasonIds.has(s.seasonId)) return false;
      if (s.seasonNumber <= (highest.get(s.showId) ?? -1)) return false;
      if (s.airDate === null || s.airDate > today) return true;
      return Math.round((todayMs - Date.parse(s.airDate)) / DAY_MS) <= NEW_SEASON_RECENT_DAYS;
    })
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank) return byRank;
      if (a.airDate && b.airDate && a.airDate !== b.airDate) {
        return rank(a) === 0 ? (a.airDate < b.airDate ? 1 : -1) : a.airDate < b.airDate ? -1 : 1;
      }
      return a.showTitle.localeCompare(b.showTitle) || a.seasonNumber - b.seasonNumber;
    })
    .slice(0, NEW_SEASONS_LIMIT);
}
