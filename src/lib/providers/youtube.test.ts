// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getPlaylistVideoIds, getVideos, parseDuration, YouTubeError } from "./youtube";
import page1 from "./__fixtures__/youtube-playlist-page1.json";
import page2 from "./__fixtures__/youtube-playlist-page2.json";
import videos from "./__fixtures__/youtube-videos.json";

vi.mock("server-only", () => ({}));

const BASE = "http://youtube.test/youtube/v3";
const KEY = "yt-key-for-tests";

type Captured = { url: URL; headers: Headers };
let captured: Captured[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function route(url: URL): Response {
  if (url.pathname.endsWith("/playlistItems")) {
    return json(url.searchParams.get("pageToken") === "PAGE2" ? page2 : page1);
  }
  if (url.pathname.endsWith("/videos")) {
    const wanted = new Set(url.searchParams.get("id")!.split(","));
    return json({ ...videos, items: videos.items.filter((v) => wanted.has(v.id)) });
  }
  return json({ error: "not found" }, 404);
}

beforeEach(() => {
  captured = [];
  vi.stubEnv("YOUTUBE_API_BASE_URL", BASE);
  vi.stubEnv("YOUTUBE_API_KEY", KEY);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      captured.push({ url, headers: new Headers(init?.headers) });
      return route(url);
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.spyOn(console, "error").mockRestore();
});

test("reads every page of a playlist, keeping its order and only well-formed video ids", async () => {
  expect(await getPlaylistVideoIds("PLinvented123")).toEqual(["vidAAAAAAA1", "vidBBBBBBB2", "vidCCCCCCC3"]);
  expect(captured).toHaveLength(2);
  const first = captured[0].url;
  expect(first.pathname).toBe("/youtube/v3/playlistItems");
  expect(first.searchParams.get("playlistId")).toBe("PLinvented123");
  expect(first.searchParams.get("part")).toBe("contentDetails");
  expect(first.searchParams.get("maxResults")).toBe("50");
  expect(captured[1].url.searchParams.get("pageToken")).toBe("PAGE2");
});

test("stops after 20 pages (1,000 videos), however long the playlist", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      captured.push({ url: new URL(String(input)), headers: new Headers() });
      return json(page1); // always has a next page
    }),
  );
  await getPlaylistVideoIds("PLinvented123");
  expect(captured).toHaveLength(20);
});

test("the key goes in a header, never the URL (logs keep URLs)", async () => {
  await getPlaylistVideoIds("PLinvented123");
  await getVideos(["vidAAAAAAA1"]);
  for (const c of captured) {
    expect(c.url.href).not.toContain(KEY);
    expect(c.headers.get("x-goog-api-key")).toBe(KEY);
  }
});

test("reads each video's title, channel and length, in the order asked, skipping missing ones", async () => {
  expect(await getVideos(["vidBBBBBBB2", "vidGONEGONE", "vidAAAAAAA1", "vidCCCCCCC3"])).toEqual([
    { id: "vidBBBBBBB2", title: "Invented Speedrun Marathon", channel: "Invented Runs", minutes: 125 },
    { id: "vidAAAAAAA1", title: "Invented Build: A Lighthouse in Forty Minutes", channel: "Invented Workshop", minutes: 41.5 },
    { id: "vidCCCCCCC3", title: "Invented Live Stream", channel: "Invented Live", minutes: null },
  ]);
  const url = captured[0].url;
  expect(url.pathname).toBe("/youtube/v3/videos");
  expect(url.searchParams.get("part")).toBe("snippet,contentDetails");
});

test("asks for at most 50 videos a request, and nothing for no ids", async () => {
  const ids = Array.from({ length: 120 }, (_, i) => `vid${String(i).padStart(8, "0")}`);
  await getVideos(ids);
  expect(captured.map((c) => c.url.searchParams.get("id")!.split(",").length)).toEqual([50, 50, 20]);
  captured = [];
  expect(await getVideos([])).toEqual([]);
  expect(captured).toHaveLength(0);
});

test.each([
  ["PT41M30S", 41.5],
  ["PT2H5M", 125],
  ["P1DT1H", 1500],
  ["PT20S", 1],
  ["P0D", null],
  ["PT0S", null],
  ["nonsense", null],
  [undefined, null],
])("duration %s is %s minutes", (iso, minutes) => {
  expect(parseDuration(iso)).toBe(minutes);
});

test("a failure carries the status only, never the body", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => json({ error: { message: "secret detail" } }, 403)));
  const err = await getVideos(["vidAAAAAAA1"]).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(YouTubeError);
  expect((err as YouTubeError).status).toBe(403);
  expect(String((err as Error).message)).not.toContain("secret detail");
});

test("a network failure or no key is a YouTubeError with no status", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
  await expect(getPlaylistVideoIds("PLinvented123")).rejects.toMatchObject({ name: "YouTubeError", status: null });

  vi.stubEnv("YOUTUBE_API_KEY", "");
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  await expect(getVideos(["vidAAAAAAA1"])).rejects.toMatchObject({ name: "YouTubeError", status: null });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("INV-006: requests carry only the playlist or video ids", async () => {
  await getPlaylistVideoIds("PLinvented123");
  await getVideos(["vidAAAAAAA1", "vidBBBBBBB2"]);
  const allowed = new Set(["part", "maxResults", "playlistId", "pageToken", "id"]);
  for (const c of captured) {
    for (const key of c.url.searchParams.keys()) expect(allowed).toContain(key);
    expect([...c.headers.keys()].sort()).toEqual(["accept", "x-goog-api-key"]);
  }
});
