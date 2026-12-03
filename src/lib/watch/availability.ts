import { tmdbImageUrl } from "@/lib/providers/tmdb";
import type { RegionAvailability, WatchProvider, WatchProviders } from "@/lib/providers/types";

export type { WatchProvider };

export const DEFAULT_REGION = "GB";
export const MAX_SERVICES = 100;

export type ProviderChip = { id: number; name: string; logoUrl: string | null; yours: boolean };

const NONE: RegionAvailability = { link: null, flatrate: [], free: [], ads: [], rent: [], buy: [] };

/** The country's English name; the code itself when it isn't one Intl knows. */
export function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Countries the catalogue has data for, sorted by name. */
export function regionsOf(catalogue: WatchProvider[]): { code: string; name: string }[] {
  const codes = new Set(catalogue.flatMap((p) => Object.keys(p.priorities)));
  return [...codes].map((code) => ({ code, name: regionName(code) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The services offered in a region, in that region's display order. */
export function servicesFor(catalogue: WatchProvider[], region: string): WatchProvider[] {
  return catalogue
    .filter((p) => p.priorities[region] !== undefined)
    .sort((a, b) => a.priorities[region] - b.priorities[region] || a.name.localeCompare(b.name));
}

/** "stream" (flatrate, free or ads) beats "rent"; buying never counts as being on a service. */
export function matchOnServices(wp: WatchProviders | null, region: string, services: number[]): "stream" | "rent" | null {
  const r = wp?.[region];
  if (!r || services.length === 0) return null;
  const mine = new Set(services);
  if ([...r.flatrate, ...r.free, ...r.ads].some((id) => mine.has(id))) return "stream";
  if (r.rent.some((id) => mine.has(id))) return "rent";
  return null;
}

/** The panel's rows: yours first, then the region's display order; ids the catalogue doesn't know are dropped. */
export function providerRows(
  wp: WatchProviders | null,
  region: string,
  catalogue: WatchProvider[],
  services: number[],
): { link: string | null; stream: ProviderChip[]; rent: ProviderChip[]; buy: ProviderChip[] } | null {
  if (!wp) return null;
  const r = wp[region] ?? NONE;
  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const mine = new Set(services);
  const chips = (ids: number[]): ProviderChip[] =>
    [...new Set(ids)]
      .flatMap((id) => {
        const p = byId.get(id);
        return p ? [{ p, chip: { id, name: p.name, logoUrl: tmdbImageUrl(p.logoPath, "w92"), yours: mine.has(id) && p.priorities[region] !== undefined } }] : [];
      })
      .sort(
        (a, b) =>
          Number(b.chip.yours) - Number(a.chip.yours) ||
          (a.p.priorities[region] ?? Infinity) - (b.p.priorities[region] ?? Infinity),
      )
      .map((x) => x.chip);
  return { link: r.link, stream: chips([...r.flatrate, ...r.free, ...r.ads]), rent: chips(r.rent), buy: chips(r.buy) };
}
