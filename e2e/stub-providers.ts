// Stub TMDB, IGDB, Hardcover, Twitch and YouTube for e2e, so the app never calls the real providers.
// playwright.config.ts starts it and points the app at it through
// TMDB_API_BASE_URL, IGDB_API_BASE_URL and TWITCH_TOKEN_URL.
// Run with: node --experimental-strip-types e2e/stub-providers.ts
//
// Search terms with special meaning (anything else returns every fixture):
//   "tmdb-down" → TMDB answers 429; "igdb-down" → IGDB answers 500;
//   "hardcover-down" → Hardcover answers 503; "hardcover-slow" → Hardcover answers
//   only after HARDCOVER_SLOW_MS, past the app's 5 s request timeout;
//   "nothing" → all providers return no results.
//
// "watchfix": TMDB answers fixtures/tmdb-search-watch.json (the where-to-watch and
// new-seasons fixtures). GET /watch/providers/(movie|tv) serves tmdb-watch-providers.json.
//
// Recommendations: TMDB discover and IGDB games by genre answer with fixtures
// (TMDB films have a page 2 of three more; any other later page is empty).
// The genre lists hold a stub genre named "recs-down" whose discover requests
// fail (TMDB 503, IGDB 500), and a Hardcover search for "recs-down" (a book
// genre search) answers 503. A test gives the library that genre to make every
// recommendation request fail. Discover requests carry no search term.
//
// GET /__requests lists every TMDB, IGDB and Twitch request received, with its
// search term, so a test can check which calls the app made. Hardcover's are
// listed apart, at /__requests?provider=hardcover, so the specs that count the
// calls of the other providers don't see them.
//
// YouTube (GET /youtube/playlistItems, /youtube/videos): the playlist
// "PLe2eInvented" holds e2eVideo001 and e2eVideo002, "PLe2eMissing" answers 404
// and "PLe2eDown" 503; /youtube/videos knows the three videos in
// fixtures/youtube-videos.json and nothing else. Its calls are listed at
// /__requests?provider=youtube, with whether the key came in the header.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";

const PORT = 3101;

type Json = unknown;
type Logged = { provider: "tmdb" | "igdb" | "twitch" | "hardcover"; path: string; term?: string };

const fixtures = join(import.meta.dirname, "fixtures");
const load = (name: string): Json => JSON.parse(readFileSync(join(fixtures, name), "utf8"));

const tmdbSearch = load("tmdb-search.json");
const tmdbSearchWatch = load("tmdb-search-watch.json");
const tmdbWatchProviders = load("tmdb-watch-providers.json");
const tmdbMovies = load("tmdb-movies.json") as Record<string, Json>;
const tmdbShows = load("tmdb-shows.json") as Record<string, Json>;
const tmdbSeasons = load("tmdb-seasons.json") as Record<string, Record<string, Json>>;
const igdbGames = load("igdb-games.json") as { id: number }[];
const igdbTimeToBeats = load("igdb-time-to-beats.json") as { game_id: number }[];
type Genre = { id: number; name: string };
const tmdbGenres = load("tmdb-genres.json") as Record<"movie" | "tv", { genres: Genre[] }>;
const tmdbDiscover = load("tmdb-discover.json") as Record<"movie" | "tv" | "moviePage2", Json>;
const igdbGenres = load("igdb-genres.json") as Genre[];

/** The stub genre whose recommendation requests fail, and its ids. */
const RECS_DOWN = "recs-down";
const TMDB_RECS_DOWN = String(tmdbGenres.movie.genres.find((g) => g.name === RECS_DOWN)?.id);
const IGDB_RECS_DOWN = String(igdbGenres.find((g) => g.name === RECS_DOWN)?.id);

const hardcoverSearch = load("hardcover-search.json");
const hardcoverBooks = load("hardcover-books.json") as Record<string, Json>;

const requests: Logged[] = [];

const youtubeVideos = load("youtube-videos.json") as { items: { id: string }[] };
const YOUTUBE_PLAYLIST = ["e2eVideo001", "e2eVideo002"];
type YouTubeLogged = { path: string; params: Record<string, string>; keyInHeader: boolean };
const youtubeRequests: YouTubeLogged[] = [];

function youtube(path: string, url: URL, req: IncomingMessage, res: ServerResponse) {
  youtubeRequests.push({
    path,
    params: Object.fromEntries(url.searchParams),
    keyInHeader: req.headers["x-goog-api-key"] === "SENTINEL_YOUTUBE_7f3a",
  });
  if (path === "/playlistItems") {
    const id = url.searchParams.get("playlistId");
    if (id === "PLe2eDown") return send(res, 503, { error: { code: 503 } });
    if (id !== "PLe2eInvented") return send(res, 404, { error: { code: 404, reason: "playlistNotFound" } });
    return send(res, 200, { items: YOUTUBE_PLAYLIST.map((videoId) => ({ contentDetails: { videoId } })) });
  }
  if (path === "/videos") {
    const wanted = new Set((url.searchParams.get("id") ?? "").split(","));
    return send(res, 200, { items: youtubeVideos.items.filter((v) => wanted.has(v.id)) });
  }
  send(res, 404, {});
}

const HARDCOVER_SLOW_MS = 6500;

function send(res: ServerResponse, status: number, body: Json) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function tmdb(path: string, url: URL, res: ServerResponse) {
  if (path === "/search/multi") {
    const term = url.searchParams.get("query") ?? "";
    requests.push({ provider: "tmdb", path, term });
    if (term.includes("tmdb-down")) return send(res, 429, { status_message: "Too many requests" });
    if (term.includes("nothing")) return send(res, 200, { page: 1, results: [] });
    if (term.includes("watchfix")) return send(res, 200, tmdbSearchWatch);
    return send(res, 200, tmdbSearch);
  }
  requests.push({ provider: "tmdb", path });

  let m = path.match(/^\/genre\/(movie|tv)\/list$/);
  if (m) return send(res, 200, tmdbGenres[m[1] as "movie" | "tv"]);
  if (/^\/watch\/providers\/(movie|tv)$/.test(path)) return send(res, 200, tmdbWatchProviders);
  m = path.match(/^\/discover\/(movie|tv)$/);
  if (m) {
    if (url.searchParams.get("with_genres") === TMDB_RECS_DOWN) return send(res, 503, { status_message: "stub outage" });
    // Page 2 of films holds three more, so a row can be seen filling from further down; later pages are empty.
    const page = url.searchParams.get("page") ?? "1";
    if (page === "2" && m[1] === "movie") return send(res, 200, tmdbDiscover.moviePage2);
    if (page !== "1") return send(res, 200, { page: Number(page), results: [] });
    return send(res, 200, tmdbDiscover[m[1] as "movie" | "tv"]);
  }
  m = path.match(/^\/movie\/(\d+)$/);
  if (m) return tmdbMovies[m[1]] ? send(res, 200, tmdbMovies[m[1]]) : send(res, 404, {});
  m = path.match(/^\/tv\/(\d+)$/);
  if (m) return tmdbShows[m[1]] ? send(res, 200, tmdbShows[m[1]]) : send(res, 404, {});
  m = path.match(/^\/tv\/(\d+)\/season\/(\d+)$/);
  if (m) {
    const season = tmdbSeasons[m[1]]?.[m[2]];
    return season ? send(res, 200, season) : send(res, 404, {});
  }
  send(res, 404, {});
}

function igdb(path: string, body: string, res: ServerResponse) {
  const search = body.match(/search "((?:[^"\\]|\\.)*)"/);
  if (path === "/games" && search) {
    const term = search[1];
    requests.push({ provider: "igdb", path, term });
    if (term.includes("igdb-down")) return send(res, 500, { message: "stub outage" });
    if (term.includes("nothing")) return send(res, 200, []);
    return send(res, 200, igdbGames);
  }
  requests.push({ provider: "igdb", path });

  if (path === "/genres") return send(res, 200, igdbGenres);
  const genre = body.match(/where genres = \((\d+)\)/)?.[1];
  if (path === "/games" && genre) {
    if (genre === IGDB_RECS_DOWN) return send(res, 500, { message: "stub outage" });
    return send(res, 200, igdbGames);
  }
  const id = Number(body.match(/where (?:game_)?id = (\d+)/)?.[1]);
  if (path === "/games") return send(res, 200, igdbGames.filter((g) => g.id === id));
  if (path === "/game_time_to_beats") return send(res, 200, igdbTimeToBeats.filter((t) => t.game_id === id));
  send(res, 404, {});
}

// GraphQL: one top-level field per request, like the real client sends.
function hardcover(body: string, res: ServerResponse) {
  let query = "";
  try {
    query = String((JSON.parse(body) as { query?: unknown }).query ?? "");
  } catch {
    return send(res, 400, {});
  }
  if (query.includes("search(")) {
    const term = query.match(/search\(query: "((?:[^"\\]|\\.)*)"/)?.[1] ?? "";
    requests.push({ provider: "hardcover", path: "/graphql", term });
    if (term.includes("hardcover-down") || term === RECS_DOWN) return send(res, 503, { error: "stub outage" });
    if (term.includes("hardcover-slow")) {
      // The app gives up first; answer anyway unless it has already hung up.
      setTimeout(() => {
        if (!res.destroyed) send(res, 200, hardcoverSearch);
      }, HARDCOVER_SLOW_MS);
      return;
    }
    if (term.includes("nothing")) return send(res, 200, { data: { search: { results: { hits: [] } } } });
    return send(res, 200, hardcoverSearch);
  }
  requests.push({ provider: "hardcover", path: "/graphql" });
  if (query.includes("books_by_pk")) {
    const id = query.match(/books_by_pk\(id: (\d+)\)/)?.[1] ?? "";
    return send(res, 200, { data: { books_by_pk: hardcoverBooks[id] ?? null } });
  }
  send(res, 200, { data: {} });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  const path = url.pathname;

  if (path === "/__health") return send(res, 200, { ok: true });
  if (path === "/__requests" && url.searchParams.get("provider") === "youtube") return send(res, 200, youtubeRequests);
  if (path === "/__requests") {
    const hardcoverOnly = url.searchParams.get("provider") === "hardcover";
    return send(res, 200, requests.filter((r) => (r.provider === "hardcover") === hardcoverOnly));
  }
  if (path.startsWith("/youtube/") && req.method === "GET") return youtube(path.slice("/youtube".length), url, req, res);
  if (path.startsWith("/tmdb/")) return tmdb(path.slice("/tmdb".length), url, res);
  if (path.startsWith("/igdb/") && req.method === "POST") {
    return igdb(path.slice("/igdb".length), await readBody(req), res);
  }
  if (path === "/hardcover" && req.method === "POST") return hardcover(await readBody(req), res);
  if (path === "/twitch/token" && req.method === "POST") {
    requests.push({ provider: "twitch", path });
    return send(res, 200, { access_token: "stub-token", expires_in: 3600, token_type: "bearer" });
  }
  send(res, 404, {});
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Stub providers listening on http://127.0.0.1:${PORT}`);
});
