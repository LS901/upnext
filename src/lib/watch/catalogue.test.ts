// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { fetchTmdbWatchProviders } from "@/lib/providers/tmdb";
import { ProviderError } from "@/lib/providers/types";
import { getWatchCatalogue } from "./catalogue";

vi.mock("server-only", () => ({}));
const cache = vi.hoisted(() => ({ cacheLife: vi.fn() }));
vi.mock("next/cache", () => cache);
vi.mock("@/app/search/shared", () => ({ logProviderFailure: vi.fn() }));
vi.mock("@/lib/providers/tmdb", () => ({ fetchTmdbWatchProviders: vi.fn() }));

beforeEach(() => {
  cache.cacheLife.mockClear();
  vi.mocked(fetchTmdbWatchProviders).mockReset();
});

test("movie and TV merge by id", async () => {
  vi.mocked(fetchTmdbWatchProviders).mockImplementation(async (kind) => [
    { id: 8, name: "Harbour", logoPath: null, priorities: (kind === "movie" ? { GB: 1 } : { US: 2 }) as Record<string, number> },
  ]);
  expect(await getWatchCatalogue()).toEqual([{ id: 8, name: "Harbour", logoPath: null, priorities: { GB: 1, US: 2 } }]);
  expect(cache.cacheLife).toHaveBeenCalledWith("days");
});

test("an empty catalogue is unavailable and cached for seconds only", async () => {
  vi.mocked(fetchTmdbWatchProviders).mockResolvedValue([]);
  expect(await getWatchCatalogue()).toBeNull();
  expect(cache.cacheLife).toHaveBeenCalledWith("seconds");
});

test("a provider failure is null, not thrown", async () => {
  vi.mocked(fetchTmdbWatchProviders).mockRejectedValue(new ProviderError("tmdb", 503));
  expect(await getWatchCatalogue()).toBeNull();
});
