import { expect, test, vi } from "vitest";
import type { UpNextRow } from "@/lib/library/queries";
import type { WatchProvider, WatchProviders } from "@/lib/providers/types";
vi.mock("server-only", () => ({}));

import { filterQueue, usableServices } from "./queue-filter";

const empty = { link: null, flatrate: [], free: [], ads: [], rent: [], buy: [] };

const movie = (entryId: string, itemId: string, mediaType: "movie" | "show" = "movie") =>
  ({ kind: "item", entryId, itemId, mediaType, title: entryId }) as unknown as UpNextRow;
const season = (entryId: string, showId: string) =>
  ({ kind: "season", entryId, showId, showTitle: entryId, number: 1 }) as unknown as UpNextRow;

const stream: WatchProviders = { GB: { ...empty, flatrate: [8] } };
const rent: WatchProviders = { GB: { ...empty, rent: [8] } };
const buy: WatchProviders = { GB: { ...empty, buy: [8] } };

test("a season row matches through its show's providers", () => {
  const out = filterQueue([season("e1", "show1")], new Map([["show1", stream]]), "GB", [8]);
  expect(out.map((o) => o.row.entryId)).toEqual(["e1"]);
  expect(out[0].rent).toBe(false);
});

test("a rent-only match is kept with rent: true", () => {
  const out = filterQueue([movie("e1", "m1")], new Map([["m1", rent]]), "GB", [8]);
  expect(out).toHaveLength(1);
  expect(out[0].rent).toBe(true);
});

test("buy-only, null providers and own entries are dropped", () => {
  const rows = [movie("e1", "m1"), movie("e2", "m2"), movie("e3", "own1", "show")];
  const out = filterQueue(rows, new Map<string, WatchProviders | null>([["m1", buy], ["m2", null]]), "GB", [8]);
  expect(out).toEqual([]);
});

test("order is kept", () => {
  const rows = [movie("e1", "m1"), movie("e2", "m2"), season("e3", "s1")];
  const map = new Map([["m1", stream], ["m2", rent], ["s1", stream]]);
  expect(filterQueue(rows, map, "GB", [8]).map((o) => o.row.entryId)).toEqual(["e1", "e2", "e3"]);
});

test("no services gives []", () => {
  expect(filterQueue([movie("e1", "m1")], new Map([["m1", stream]]), "GB", [])).toEqual([]);
});

const catalogue: WatchProvider[] = [
  { id: 8, name: "Harbour Stream", logoPath: null, priorities: { GB: 1 } },
  { id: 9, name: "Lantern Plus", logoPath: null, priorities: { US: 1 } },
];

test("usableServices drops saved services the region doesn't offer", () => {
  expect(usableServices([8, 9, 77], "GB", catalogue)).toEqual([8]);
  expect(usableServices([9], "GB", catalogue)).toEqual([]);
});

test("usableServices keeps the saved ids when there is no catalogue", () => {
  expect(usableServices([8, 9], "GB", null)).toEqual([8, 9]);
});
