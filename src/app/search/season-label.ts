import { formatDuration } from "@/lib/format/duration";
import type { SeasonDetails } from "@/lib/providers/types";

/** "Season 2", or "Specials" for season 0. */
export function seasonName(number: number): string {
  return number === 0 ? "Specials" : `Season ${number}`;
}

/**
 * What's known about a season besides its name: "8 episodes · 2022". Unknown
 * parts are left out. Never a synopsis or episode title (INV-004).
 */
export function seasonDetails(season: Pick<SeasonDetails, "episodeCount" | "airDate">): string[] {
  const parts: string[] = [];
  if (season.episodeCount !== null) {
    parts.push(`${season.episodeCount} ${season.episodeCount === 1 ? "episode" : "episodes"}`);
  }
  const year = season.airDate?.match(/^(\d{4})/)?.[1];
  if (year) parts.push(year);
  return parts;
}

/** "Season 2 · 8 episodes · 2022", or "Specials · …" for season 0. */
export function seasonLabel(season: Pick<SeasonDetails, "number" | "episodeCount" | "airDate">): string {
  return [seasonName(season.number), ...seasonDetails(season)].join(" · ");
}

/**
 * A tracked season's details line, as My library's season rows read it:
 * "8 episodes · 2022 · Time to finish: 6 h 40 min". Never a synopsis (INV-004).
 */
export function seasonFacts(
  season: Pick<SeasonDetails, "episodeCount" | "airDate"> & { runtimeMinutes: number | null },
): string[] {
  return [...seasonDetails(season), `Time to finish: ${formatDuration(season.runtimeMinutes)}`];
}
