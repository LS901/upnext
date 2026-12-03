import { queuedRef } from "@/app/library/rows";
import type { UpNextRow } from "@/lib/library/queries";
import type { WatchProvider, WatchProviders } from "@/lib/providers/types";
import { matchOnServices, servicesFor } from "./availability";

/**
 * The saved services the user's current country actually offers. A service saved
 * under another country must never match; with no catalogue to check against, the
 * saved ids are used as they are.
 */
export function usableServices(saved: number[], region: string, catalogue: WatchProvider[] | null): number[] {
  if (!catalogue) return saved;
  const offered = new Set(servicesFor(catalogue, region).map((p) => p.id));
  return saved.filter((id) => offered.has(id));
}

/**
 * The queue rows on the user's services, in the queue's order. A season row
 * matches through its show. `rent` is true when a service only rents it. An item
 * with no provider data (imported earlier, or an own entry) never matches.
 */
export function filterQueue(
  rows: UpNextRow[],
  providers: Map<string, WatchProviders | null>,
  region: string,
  services: number[],
): { row: UpNextRow; rent: boolean }[] {
  return rows.flatMap((row) => {
    const match = matchOnServices(providers.get(queuedRef(row).itemId) ?? null, region, services);
    return match ? [{ row, rent: match === "rent" }] : [];
  });
}
