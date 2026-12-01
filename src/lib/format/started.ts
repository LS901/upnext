import { formatDay } from "@/lib/library/dashboard-summary";

const DAY_MS = 86_400_000;

/**
 * "Started 12 Nov · 19 days in" for an entry's `started_at`, counted in UTC
 * calendar days against `today` ("2026-12-01"); "Started today" on the same day.
 */
export function startedLabel(startedAt: string, today: string): string {
  const day = startedAt.slice(0, 10);
  const days = Math.max(0, Math.round((Date.parse(today.slice(0, 10)) - Date.parse(day)) / DAY_MS));
  if (days === 0) return "Started today";
  return `Started ${formatDay(day, today)} · ${days} ${days === 1 ? "day" : "days"} in`;
}
