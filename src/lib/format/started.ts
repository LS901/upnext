import { formatDay } from "@/lib/library/dashboard-summary";
import type { EntryStatus } from "@/lib/library/status";

const DAY_MS = 86_400_000;

/**
 * An entry's `started_at` as text, counted in UTC calendar days against `today`
 * ("2026-12-01"): "Started 12 Nov · 19 days in" while it is In progress or
 * Paused; just "Started 12 Nov" once Finished or Dropped, when the count would
 * keep running for nothing. "Started today" on the same day.
 */
export function startedLabel(startedAt: string, today: string, status: EntryStatus): string {
  const day = startedAt.slice(0, 10);
  const days = Math.max(0, Math.round((Date.parse(today.slice(0, 10)) - Date.parse(day)) / DAY_MS));
  if (days === 0) return "Started today";
  const started = `Started ${formatDay(day, today)}`;
  if (status !== "in_progress" && status !== "paused") return started;
  return `${started} · ${days} ${days === 1 ? "day" : "days"} in`;
}
