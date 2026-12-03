// @vitest-environment node
// The search cache: what it keeps, for how long, and that a provider failure is
// kept for seconds only, so a retry soon asks the provider again.
import { beforeEach, expect, test, vi } from "vitest";
import { ProviderError, type SearchResult } from "./types";

vi.mock("server-only", () => ({}));
const cache = vi.hoisted(() => ({ cacheLife: vi.fn() }));
vi.mock("next/cache", () => cache);
const clients = vi.hoisted(() => ({ searchTmdb: vi.fn(), searchIgdb: vi.fn(), searchHardcover: vi.fn() }));
vi.mock("./tmdb", () => ({ searchTmdb: clients.searchTmdb }));
vi.mock("./igdb", () => ({ searchIgdb: clients.searchIgdb }));
vi.mock("./hardcover", () => ({ searchHardcover: clients.searchHardcover }));

const { cachedSearch } = await import("./cached-search");

const lantern: SearchResult = {
  provider: "tmdb",
  providerId: "9001",
  mediaType: "movie",
  title: "Invented Lantern",
  year: 2019,
  imageUrl: null,
};

beforeEach(() => {
  cache.cacheLife.mockReset();
  for (const fn of Object.values(clients)) fn.mockReset();
});

// What one cached call asked for: a profile name or its numbers, in seconds.
type Life = string | { stale?: number; revalidate?: number; expire?: number };
const life = (): Life => {
  expect(cache.cacheLife).toHaveBeenCalledOnce();
  return cache.cacheLife.mock.calls[0][0] as Life;
};

test("results are kept for 5 minutes and asked for with the search text alone", async () => {
  clients.searchTmdb.mockResolvedValue([lantern]);
  expect(await cachedSearch("tmdb", "lantern")).toEqual({ ok: true, results: [lantern] });
  expect(clients.searchTmdb).toHaveBeenCalledWith("lantern");
  expect(life()).toEqual({ revalidate: 300, expire: 600 });
});

test.each(["tmdb", "igdb", "hardcover"] as const)("%s: each provider's own client answers", async (provider) => {
  const client = { tmdb: clients.searchTmdb, igdb: clients.searchIgdb, hardcover: clients.searchHardcover }[provider];
  client.mockResolvedValue([]);
  await cachedSearch(provider, "lantern");
  expect(client).toHaveBeenCalledOnce();
});

test("a failure is returned, not thrown, and expires within seconds, even from a shared store", async () => {
  clients.searchHardcover.mockRejectedValue(new ProviderError("hardcover", null));
  expect(await cachedSearch("hardcover", "lantern")).toEqual({ ok: false, provider: "hardcover", status: null });

  // A shared (remote) store may serve an entry until it expires, so expiry,
  // not revalidation, is what decides how long a failure can be seen.
  const kept = life();
  expect(typeof kept).toBe("object");
  const { revalidate, expire } = kept as Exclude<Life, string>;
  expect(revalidate).toBeLessThanOrEqual(1);
  expect(expire).toBeLessThanOrEqual(2);
});

test("anything but a provider failure is thrown, not cached as a failure", async () => {
  clients.searchIgdb.mockRejectedValue(new TypeError("bug"));
  await expect(cachedSearch("igdb", "lantern")).rejects.toThrow("bug");
});
