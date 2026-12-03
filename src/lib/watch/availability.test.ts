import { expect, test, vi } from "vitest";
import type { WatchProvider, WatchProviders } from "@/lib/providers/types";
vi.mock("server-only", () => ({}));

import { matchOnServices, providerRows, regionName, regionsOf, servicesFor } from "./availability";

const empty = { link: null, flatrate: [], free: [], ads: [], rent: [], buy: [] };
const CATALOGUE: WatchProvider[] = [
  { id: 8, name: "Harbour Stream", logoPath: "/h.png", priorities: { GB: 2, US: 1 } },
  { id: 9, name: "Lantern Plus", logoPath: null, priorities: { GB: 1 } },
  { id: 10, name: "Quill Rentals", logoPath: "/q.png", priorities: { US: 3 } },
];

test("matchOnServices: stream beats rent", () => {
  const wp: WatchProviders = { GB: { ...empty, flatrate: [8], rent: [9] } };
  expect(matchOnServices(wp, "GB", [8, 9])).toBe("stream");
  expect(matchOnServices({ GB: { ...empty, free: [8] } }, "GB", [8])).toBe("stream");
  expect(matchOnServices({ GB: { ...empty, ads: [8] } }, "GB", [8])).toBe("stream");
});

test("matchOnServices: rent only gives rent, buy only gives null", () => {
  expect(matchOnServices({ GB: { ...empty, rent: [9] } }, "GB", [9])).toBe("rent");
  expect(matchOnServices({ GB: { ...empty, buy: [9] } }, "GB", [9])).toBeNull();
});

test("matchOnServices: nothing to match gives null", () => {
  expect(matchOnServices(null, "GB", [8])).toBeNull();
  expect(matchOnServices({ GB: { ...empty, flatrate: [8] } }, "GB", [])).toBeNull();
  expect(matchOnServices({ GB: { ...empty, flatrate: [8] } }, "GB", [99])).toBeNull();
  expect(matchOnServices({ US: { ...empty, flatrate: [8] } }, "GB", [8])).toBeNull();
});

test("providerRows puts yours first, then region priority, and drops ids not in the catalogue", () => {
  const wp: WatchProviders = { GB: { ...empty, link: "https://example.test/j", flatrate: [9, 8, 777], buy: [10] } };
  const rows = providerRows(wp, "GB", CATALOGUE, [8]);
  expect(rows?.link).toBe("https://example.test/j");
  expect(rows?.stream.map((c) => [c.id, c.yours])).toEqual([
    [8, true],
    [9, false],
  ]);
  expect(rows?.stream[0].logoUrl).toBe("https://image.tmdb.org/t/p/w92/h.png");
  expect(rows?.stream[1].logoUrl).toBeNull();
  expect(rows?.buy.map((c) => c.id)).toEqual([10]);
  expect(rows?.rent).toEqual([]);
});

test("providerRows: a region absent from the data is empty, and no data at all is null", () => {
  expect(providerRows({ US: { ...empty, flatrate: [8] } }, "GB", CATALOGUE, [8])).toEqual({
    link: null,
    stream: [],
    rent: [],
    buy: [],
  });
  expect(providerRows(null, "GB", CATALOGUE, [8])).toBeNull();
});

test("servicesFor keeps only services with a priority in the region, in priority order", () => {
  expect(servicesFor(CATALOGUE, "GB").map((p) => p.id)).toEqual([9, 8]);
  expect(servicesFor(CATALOGUE, "FR")).toEqual([]);
});

test("regionsOf lists each region once, sorted by name", () => {
  expect(regionsOf(CATALOGUE)).toEqual([
    { code: "GB", name: "United Kingdom" },
    { code: "US", name: "United States" },
  ]);
});

test("regionName names a country and falls back to the code", () => {
  expect(regionName("GB")).toBe("United Kingdom");
  expect(regionName("zz1")).toBe("zz1");
});

test("a saved service not offered in the current region never matches and is never yours", () => {
  // 10 is only offered in US; it is saved, and (oddly) listed in GB's data.
  const wp: WatchProviders = { GB: { ...empty, flatrate: [10] }, US: { ...empty, flatrate: [10] } };
  expect(servicesFor(CATALOGUE, "GB").some((p) => p.id === 10)).toBe(false);
  expect(matchOnServices({ GB: { ...empty }, US: { ...empty, flatrate: [10] } }, "GB", [10])).toBeNull();
  const rows = providerRows(wp, "GB", CATALOGUE, [10]);
  expect(rows?.stream.map((c) => [c.id, c.yours])).toEqual([[10, false]]);
});
