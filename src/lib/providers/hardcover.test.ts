// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { discoverHardcover, getHardcoverDetails, resetHardcoverLimiterForTests, searchHardcover } from "./hardcover";
import { ProviderError } from "./types";
import search from "./__fixtures__/hardcover-search.json";
import book from "./__fixtures__/hardcover-book.json";
import bookOdd from "./__fixtures__/hardcover-book-odd.json";

vi.mock("server-only", () => ({}));

const URL_ = "http://hardcover.test/v1/graphql";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function stub(body: unknown, status = 200) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    void input;
    void init;
    return json(body, status);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const sent = (fn: ReturnType<typeof vi.fn>, i = 0) => {
  const [url, init] = fn.mock.calls[i] as [string, RequestInit];
  return { url: String(url), init, body: JSON.parse(String(init.body)) as { query: string } };
};

/** Number of fields selected directly inside the outermost braces of a query. */
function topLevelFields(query: string): number {
  let depth = 0;
  let fields = 0;
  let inString = false;
  let prevWord = false;
  for (let i = 0; i < query.length; i++) {
    const c = query[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{" || c === "(") depth++;
    else if (c === "}" || c === ")") depth--;
    const word = /[A-Za-z0-9_]/.test(c);
    if (depth === 1 && word && !prevWord && /[A-Za-z_]/.test(c)) fields++;
    prevWord = word;
  }
  return fields;
}

beforeEach(() => {
  resetHardcoverLimiterForTests();
  vi.stubEnv("HARDCOVER_API_URL", URL_);
  vi.stubEnv("HARDCOVER_API_TOKEN", "x");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Tracks a promise without awaiting it, so a test can check it under fake timers. */
function settle(p: Promise<unknown>) {
  const s: { done: boolean; value: unknown } = { done: false, value: undefined };
  p.then(
    (v) => Object.assign(s, { done: true, value: v }),
    (e: unknown) => Object.assign(s, { done: true, value: e }),
  );
  return s;
}

/** Node's AbortSignal.timeout runs on its own timers; run it on the fake clock instead. */
function fakeAbortSignalTimeout() {
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), ms);
    return controller.signal;
  });
}

/** A fetch that never answers, and rejects only when its signal aborts, as fetch does. */
function hangingFetch() {
  const fn = vi.fn(
    (input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        void input;
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

const queries = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map((_, i) => sent(fn, i).body.query);

test("search maps books, image url, year and hasAudiobook, and never maps description", async () => {
  const fn = stub(search);
  const results = await searchHardcover("orchard");
  expect(results).toEqual([
    { provider: "hardcover", providerId: "9001", mediaType: "book", title: "The Glass Orchard", year: 2014, imageUrl: "https://assets.hardcover.app/edition/9001/cover-a.jpg", hasAudiobook: true },
    { provider: "hardcover", providerId: "9002", mediaType: "book", title: "Quiet Harbour", year: null, imageUrl: null, hasAudiobook: false },
  ]);
  expect(JSON.stringify(results)).not.toContain("DESCRIPTION");
  const { url, init, body } = sent(fn);
  expect(url).toBe(URL_);
  expect((init.headers as Record<string, string>)["User-Agent"]).toBe("upnext (https://github.com/LS901/upnext)");
  expect(body.query).toContain('query_type: "book"');
  expect(body.query).toContain("per_page: 10");
});

test("search escapes the query inside the GraphQL string", async () => {
  const fn = stub(search);
  await searchHardcover('a "b" \\ c');
  expect(sent(fn).body.query).toContain('query: "a \\"b\\" \\\\ c"');
});

// The live search index sends document ids as strings ("312460"), unlike books_by_pk.
const stringIdHit = (id: unknown) => ({
  data: { search: { results: { hits: [{ document: { id, title: "Invented String Id", release_year: 1965, has_audiobook: true } }] } } },
});

test("search and discover map the live index's string ids", async () => {
  stub(stringIdHit("312460"));
  expect(await searchHardcover("dune")).toEqual([
    { provider: "hardcover", providerId: "312460", mediaType: "book", title: "Invented String Id", year: 1965, imageUrl: null, hasAudiobook: true },
  ]);
  expect((await discoverHardcover("Horror")).map((r) => r.providerId)).toEqual(["312460"]);
});

test.each(["", " ", "abc", "12a", "-5", "1.5"])("a search hit with id %j is skipped", async (id) => {
  stub(stringIdHit(id));
  expect(await searchHardcover("dune")).toEqual([]);
});

test("details map pages, audio minutes, narrators, the featured series and the x20 score", async () => {
  const fn = stub(book);
  const d = await getHardcoverDetails("9001");
  expect(d).toEqual({
    provider: "hardcover",
    mediaType: "book",
    providerId: "9001",
    title: "The Glass Orchard",
    imageRef: "https://assets.hardcover.app/edition/9001/cover-a.jpg",
    releaseDate: "2014-06-01",
    runtimeMinutes: null,
    score: 84,
    scoreCount: 1234,
    timeToBeat: null,
    timeToBeatUnavailable: false,
    seasons: null,
    book: {
      pageCount: 320,
      audioMinutes: 971,
      hasAudiobook: true,
      narrators: ["Ben Voice", "Cora Voice"],
      series: { providerId: "800", name: "Orchard Cycle", primaryBooksCount: 6, isCompleted: true, position: 1, positionLabel: "1" },
    },
    genres: ["Fantasy", "Mystery", "Adventure", "Romance", "Horror"],
    overview: null,
    watchProviders: null,
  });
  expect(sent(fn).body.query).not.toContain("description");
});

test("a book in two series with none featured uses the lowest series id", async () => {
  stub(bookOdd);
  const d = await getHardcoverDetails("9002");
  expect(d.book?.series).toEqual({ providerId: "500", name: "Tide Set", primaryBooksCount: null, isCompleted: null, position: 3, positionLabel: "3" });
});

test("a book with no pages, audio, rating or image maps to nulls", async () => {
  stub(bookOdd);
  const d = await getHardcoverDetails("9002");
  expect(d.score).toBeNull();
  expect(d.scoreCount).toBeNull();
  expect(d.imageRef).toBeNull();
  expect(d.releaseDate).toBeNull();
  expect(d.book).toMatchObject({ pageCount: null, audioMinutes: null, hasAudiobook: false, narrators: [] });
});

test("details reject a non-numeric id and a missing book", async () => {
  const fn = stub({ data: { books_by_pk: null } });
  await expect(getHardcoverDetails("1; drop")).rejects.toBeInstanceOf(ProviderError);
  expect(fn).not.toHaveBeenCalled();
  await expect(getHardcoverDetails("5")).rejects.toBeInstanceOf(ProviderError);
});

test.each([429, 503])("HTTP %i throws ProviderError carrying only the status", async (status) => {
  stub({ error: "SECRET BODY" }, status);
  const err = await searchHardcover("x").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderError);
  expect(err).toMatchObject({ provider: "hardcover", status });
  expect((err as Error).message).toBe(`hardcover request failed (${status})`);
});

test("a 200 with errors throws without echoing them", async () => {
  stub({ errors: [{ message: "query text secret" }] });
  const err = await searchHardcover("x").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderError);
  expect((err as Error).message).not.toContain("secret");
});

test("a network failure throws ProviderError", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new Error("boom token");
  }));
  const err = await searchHardcover("x").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ProviderError);
  expect((err as Error).message).not.toContain("token");
});

test.each(["x", "Bearer x", "bearer x"])("Authorization is Bearer x for the token %s", async (token) => {
  vi.stubEnv("HARDCOVER_API_TOKEN", token);
  const fn = stub(search);
  await searchHardcover("a");
  expect((sent(fn).init.headers as Record<string, string>).Authorization).toBe("Bearer x");
});

test("each request has exactly one top-level field", async () => {
  const s = stub(search);
  await searchHardcover("a");
  expect(topLevelFields(sent(s).body.query)).toBe(1);
  const d = stub(book);
  await getHardcoverDetails("9001");
  expect(topLevelFields(sent(d).body.query)).toBe(1);
});

test("the limiter starts requests at least 1000 ms apart", async () => {
  vi.useFakeTimers();
  const fn = stub(search);
  const a = searchHardcover("a");
  const b = searchHardcover("b");
  await vi.advanceTimersByTimeAsync(0);
  expect(fn).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(999);
  expect(fn).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fn).toHaveBeenCalledTimes(2);
  await Promise.all([a, b]);
});

test.each([
  ["search", () => searchHardcover("x")],
  ["details", () => getHardcoverDetails("9001")],
])("a %s request that hangs fails with ProviderError (no status) after 5 s", async (_, call) => {
  vi.useFakeTimers();
  fakeAbortSignalTimeout();
  hangingFetch();
  const result = settle(call());
  await vi.advanceTimersByTimeAsync(4999);
  expect(result.done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(result.done).toBe(true);
  expect(result.value).toBeInstanceOf(ProviderError);
  expect(result.value).toMatchObject({ provider: "hardcover", status: null });
  expect((result.value as Error).message).not.toMatch(/x|Bearer|timeout/i);
});

test("a search that would wait more than 3 s for its turn gives up at once, makes no request and holds no slot", async () => {
  vi.useFakeTimers();
  const fn = stub(book);
  // Four details requests take the turns at 0, 1, 2 and 3 s.
  const queued = [1, 2, 3, 4].map(() => getHardcoverDetails("9001"));
  // A search now would start at 4 s: more than 3 s away.
  const late = settle(searchHardcover("late"));
  await vi.advanceTimersByTimeAsync(0);
  expect(late.done).toBe(true);
  expect(late.value).toBeInstanceOf(ProviderError);
  expect(late.value).toMatchObject({ provider: "hardcover", status: null });

  // The search left the queue: the next request gets the 4 s turn, not 5 s.
  const next = getHardcoverDetails("9001");
  await vi.advanceTimersByTimeAsync(3999);
  expect(fn).toHaveBeenCalledTimes(4);
  await vi.advanceTimersByTimeAsync(1);
  expect(fn).toHaveBeenCalledTimes(5);
  await Promise.all([...queued, next]);
  expect(queries(fn).every((q) => q.includes("books_by_pk") && !q.includes("search("))).toBe(true);
});

test("a search whose turn is exactly 3 s away still waits for it", async () => {
  vi.useFakeTimers();
  const fn = stub(book);
  const queued = [1, 2, 3].map(() => getHardcoverDetails("9001"));
  const s = settle(searchHardcover("on time"));
  await vi.advanceTimersByTimeAsync(2999);
  expect(fn).toHaveBeenCalledTimes(3);
  expect(s.done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(fn).toHaveBeenCalledTimes(4);
  expect(sent(fn, 3).body.query).toContain("search(");
  await Promise.all(queued);
});

test("HARDCOVER_SEARCH_MAX_WAIT_MS raises the search cap: a search 5 s from its turn waits for it", async () => {
  vi.stubEnv("HARDCOVER_SEARCH_MAX_WAIT_MS", "10000");
  vi.useFakeTimers();
  const fn = stub(book);
  // Five details requests take the turns at 0 to 4 s; a search now starts at 5 s.
  const queued = [1, 2, 3, 4, 5].map(() => getHardcoverDetails("9001"));
  const s = settle(searchHardcover("patient"));
  await vi.advanceTimersByTimeAsync(0);
  expect(s.done).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(fn).toHaveBeenCalledTimes(6);
  expect(sent(fn, 5).body.query).toContain("search(");
  await Promise.all(queued);
});

test.each([[undefined], ["abc"], ["0"], ["-1"], [""]])(
  "HARDCOVER_SEARCH_MAX_WAIT_MS=%s leaves the 3 s search cap",
  async (value) => {
    if (value !== undefined) vi.stubEnv("HARDCOVER_SEARCH_MAX_WAIT_MS", value);
    vi.useFakeTimers();
    stub(book);
    const queued = [1, 2, 3, 4].map(() => getHardcoverDetails("9001"));
    const late = settle(searchHardcover("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect(late.done).toBe(true);
    expect(late.value).toBeInstanceOf(ProviderError);
    await vi.advanceTimersByTimeAsync(4000);
    await Promise.all(queued);
  },
);

test("a details request waits its turn however long the queue", async () => {
  vi.useFakeTimers();
  const fn = stub(book);
  const all = [1, 2, 3, 4, 5, 6].map(() => getHardcoverDetails("9001"));
  await vi.advanceTimersByTimeAsync(4999);
  expect(fn).toHaveBeenCalledTimes(5);
  await vi.advanceTimersByTimeAsync(1);
  expect(fn).toHaveBeenCalledTimes(6);
  const details = await Promise.all(all);
  expect(details.every((d) => d.title === "The Glass Orchard")).toBe(true);
});

// Covers render unoptimized, so remotePatterns can't police them: only Hardcover's CDN is kept.
const searchHit = (url: string) => ({
  data: { search: { results: { hits: [{ document: { id: 9100, title: "Invented Cover Test", image: { url } } }] } } },
});
const bookWithCover = (url: string) => ({ data: { books_by_pk: { ...book.data.books_by_pk, image: { url } } } });
const foreignCovers = [
  "https://example.test/cover.jpg",
  "http://assets.hardcover.app/edition/1/cover.jpg",
  "https://assets.hardcover.app.example.test/cover.jpg",
  "//assets.hardcover.app/edition/1/cover.jpg",
];

test("a search result keeps a cover on https://assets.hardcover.app/", async () => {
  stub(searchHit("https://assets.hardcover.app/edition/9100/cover.jpg"));
  expect((await searchHardcover("cover"))[0].imageUrl).toBe("https://assets.hardcover.app/edition/9100/cover.jpg");
});

test.each(foreignCovers)("a search result's cover %s becomes null", async (url) => {
  stub(searchHit(url));
  expect((await searchHardcover("cover"))[0].imageUrl).toBeNull();
});

test.each(foreignCovers)("a book's cover %s becomes null", async (url) => {
  stub(bookWithCover(url));
  expect((await getHardcoverDetails("9001")).imageRef).toBeNull();
});

// ---- Genres and recommendations ----------------------------------------------

test("details ask for cached_tags and keep the first 5 Genre tags only (no moods)", async () => {
  const fn = stub(book);
  const d = await getHardcoverDetails("9001");
  expect(sent(fn).body.query).toContain("cached_tags");
  expect(d.genres).toEqual(["Fantasy", "Mystery", "Adventure", "Romance", "Horror"]);
  expect(d.genres).not.toContain("dark");
});

test("a book with no cached_tags, or malformed ones, has no genres", async () => {
  stub(bookOdd);
  expect((await getHardcoverDetails("9002")).genres).toEqual([]);
  stub({ data: { books_by_pk: { ...book.data.books_by_pk, cached_tags: { Genre: "Fantasy" } } } });
  expect((await getHardcoverDetails("9001")).genres).toEqual([]);
});

test("discover is a search on the genres field, by readers, one top-level field", async () => {
  const fn = stub(search);
  const results = await discoverHardcover('Horror "quoted"');
  expect(results.map((r) => r.title)).toEqual(["The Glass Orchard", "Quiet Harbour"]);
  expect(results[0]).toEqual({
    provider: "hardcover",
    providerId: "9001",
    mediaType: "book",
    title: "The Glass Orchard",
    year: 2014,
    imageUrl: "https://assets.hardcover.app/edition/9001/cover-a.jpg",
    hasAudiobook: true,
  });
  const query = sent(fn).body.query;
  expect(query).toBe(
    '{ search(query: "Horror \\"quoted\\"", query_type: "book", per_page: 20, fields: "genres", weights: "1", typos: "0", sort: "users_count:desc") { results } }',
  );
  expect(topLevelFields(query)).toBe(1);
  expect(JSON.stringify(results)).not.toContain("INVENTED DESCRIPTION");
});

test("discover takes the search path: it gives up at once when its turn is more than 3 s away", async () => {
  vi.useFakeTimers();
  const fn = stub(book);
  const queued = [1, 2, 3, 4].map(() => getHardcoverDetails("9001"));
  const late = settle(discoverHardcover("Horror"));
  await vi.advanceTimersByTimeAsync(0);
  expect(late.done).toBe(true);
  expect(late.value).toMatchObject({ name: "ProviderError", provider: "hardcover", status: null });
  await vi.advanceTimersByTimeAsync(4000);
  await Promise.all(queued);
  expect(queries(fn).some((q) => q.includes("search("))).toBe(false);
});
