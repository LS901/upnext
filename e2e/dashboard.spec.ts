import { randomInt } from "node:crypto";
import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { hydrated } from "./library-helpers";
import { adminClient } from "./local-supabase";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

// Home: the landing page for visitors and the dashboard for signed-in users.
// Rows are made directly in the database for a fresh user, so no provider is
// called; every title is invented and unique to this file.

const APP = "http://localhost:3100";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>>; userId: string };

// Signed in once per worker (local Auth rate-limits sign-in emails). It doesn't
// seed: the first signed-in test needs the new-user state. The tests run in
// order against the same library, so a failure skips the rest.
const test = base.extend<object, { account: Account }>({
  account: [
    async ({ browser }, provide) => {
      const context = await browser.newContext({ baseURL: APP });
      const page = await context.newPage();
      const email = newEmail();
      await signInByLink(page, email, email);
      const username = (await usernameInHeader(page).textContent())!;
      const state = await context.storageState();
      await context.close();
      const { data, error } = await adminClient().from("profiles").select("id").eq("username", username).single();
      if (error) throw error;
      await provide({ state, userId: data.id });
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => provide(account.state),
});
test.describe.configure({ mode: "serial" });

// Poster URLs point at the real image CDNs; never let the browser fetch them.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/(image\.tmdb\.org|images\.igdb\.com|assets\.hardcover\.app)\//, (route) => route.abort());
});

// Recommendation rows wait on the stub providers.
const SLOW = { timeout: 30_000 };

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

const QUEUED = "Wren Harbour";
const SECOND = "Tarn Meridian";
const UNTIMED = "Ember Causeway";
const LONG_GAME =
  "Quillfeather Observatory of the Thousand Lanterns and the Wandering Cartographers Who Mapped the Silent Orchard Beyond";
const FUTURE_MOVIE = "Sable Regatta";
const FUTURE_SHOW = "Pale Lantern Row";
const PAST_MOVIE = "Dusk Almanac";
const BUSY = "Cobalt Orchard";
const FINISHED_A = "Birch Telegraph";
const FINISHED_B = "Halcyon Mortar";

async function seedLibrary(userId: string) {
  const admin = adminClient();
  const id = () => String(randomInt(10_000_000, 99_999_999));
  const movie = (title: string, runtime_minutes: number | null, release_date: string | null = null) => ({
    provider: "tmdb" as const,
    media_type: "movie" as const,
    provider_id: id(),
    title,
    runtime_minutes,
    release_date,
  });
  const { data: items, error } = await admin
    .from("items")
    .insert([
      movie(QUEUED, 100),
      movie(SECOND, 50),
      movie(UNTIMED, null),
      { provider: "igdb", media_type: "game", provider_id: id(), title: LONG_GAME },
      movie(FUTURE_MOVIE, null, day(20)),
      movie(PAST_MOVIE, null, day(-30)),
      movie(BUSY, 90),
      movie(FINISHED_A, 80),
      movie(FINISHED_B, 85),
      { provider: "tmdb", media_type: "show", provider_id: id(), title: FUTURE_SHOW },
    ])
    .select("id, title");
  if (error) throw error;
  const item = Object.fromEntries(items.map((i) => [i.title, i.id]));
  const { data: seasons, error: seasonError } = await admin
    .from("seasons")
    .insert([{ show_id: item[FUTURE_SHOW], season_number: 2, episode_count: 8, air_date: day(5) }])
    .select("id");
  if (seasonError) throw seasonError;

  const entry = (title: string, type: "movie" | "game", extra: object = {}) => ({
    user_id: userId,
    item_id: item[title],
    item_media_type: type,
    status: "backlog" as "backlog" | "in_progress" | "finished",
    up_next_position: null as number | null,
    ...extra,
  });
  const { data: entries, error: entriesError } = await admin
    .from("library_entries")
    .insert([
      entry(QUEUED, "movie", { up_next_position: 1 }),
      entry(SECOND, "movie"),
      entry(UNTIMED, "movie"),
      entry(LONG_GAME, "game", { up_next_position: 1 }),
      entry(FUTURE_MOVIE, "movie"),
      entry(PAST_MOVIE, "movie"),
      entry(BUSY, "movie", { status: "in_progress" }),
      entry(FINISHED_A, "movie", { status: "finished" }),
      entry(FINISHED_B, "movie", { status: "finished" }),
      { user_id: userId, season_id: seasons[0].id, status: "backlog" as const },
    ])
    .select("id, item_id");
  if (entriesError) throw entriesError;
  // Only the service role can write finished_at: B is the newer.
  for (const [title, ago] of [
    [FINISHED_A, 3],
    [FINISHED_B, 1],
  ] as const) {
    const finished = entries.find((e) => e.item_id === item[title])!;
    const { error: stampError } = await admin
      .from("library_entries")
      .update({ finished_at: new Date(Date.now() - ago * 864e5).toISOString() })
      .eq("id", finished.id);
    if (stampError) throw stampError;
  }
}

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const rows = (scope: Locator) => scope.getByRole("listitem");
/** The Up next number in the strip. */
const upNextNumber = async (page: Page) =>
  Number((await section(page, "Your numbers").textContent())!.match(/(\d+)\s*Up next/)![1]);
/** A Show box on Home's All tab, such as "Movies (3)". */
const showBox = (page: Page, label: string) =>
  page.getByRole("group", { name: "Show" }).getByRole("checkbox", { name: new RegExp(`^${label} \\(`) });

test("a signed-out visitor sees the landing page", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "upnext" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await expect(page.getByRole("heading", { name: "Release radar" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "In progress" })).toHaveCount(0);
  await expect(page.getByText("Keep everything you want to get to in one place, in the order you'll get to it.")).toBeVisible();
  await expect(page.getByText("Backlog")).toHaveCount(0);
  await context.close();
});

test("a new user sees one empty state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await expect(page.getByText("Nothing in your library yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Search to add something" })).toHaveAttribute("href", "/search");
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
});

test("the dashboard shows your numbers, what you're on, Up next, the radar and recently finished", async ({
  page,
  account,
}) => {
  await seedLibrary(account.userId);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const numbers = section(page, "Your numbers");
  await expect(numbers).toContainText(/7\s*Up next/);
  await expect(numbers).not.toContainText("Backlog");
  await expect(page.getByText("Backlog")).toHaveCount(0);
  await expect(numbers).toContainText("about 3 h to finish");
  await expect(numbers).toContainText(/1\s*In progress/);
  await expect(numbers).toContainText(/2\s*Finished/);

  await expect(rows(section(page, "In progress"))).toHaveText([new RegExp(BUSY)]);

  // Every not-started movie is queued; the card shows the top of the queue.
  const movies = section(page, "Movies");
  await expect(movies).toContainText(QUEUED);
  await expect(rows(movies).filter({ hasText: QUEUED }).getByRole("button", { name: "Start" })).toBeVisible();
  await expect(movies.getByRole("link", { name: "Reorder" })).toHaveAttribute("href", "/?type=movie");
  await expect(section(page, "Games")).toContainText(LONG_GAME);

  const radar = section(page, "Release radar");
  await expect(rows(radar)).toHaveCount(2);
  await expect(rows(radar).nth(0)).toContainText(`${FUTURE_SHOW} · Season 2`);
  await expect(rows(radar).nth(0)).toContainText("in 5 days");
  await expect(rows(radar).nth(1)).toContainText(FUTURE_MOVIE);
  await expect(rows(radar).nth(1)).toContainText("in 20 days");
  await expect(radar).not.toContainText(PAST_MOVIE);

  const finished = section(page, "Recently finished");
  await expect(rows(finished)).toHaveCount(2);
  await expect(rows(finished).nth(0)).toContainText(FINISHED_B);
  await expect(rows(finished).nth(1)).toContainText(FINISHED_A);
  await expect(rows(finished).nth(0)).toContainText("Finished");

  // A 120-character title wraps; it never makes the page scroll sideways.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test("a queue hidden on All stays hidden there", async ({ page }) => {
  await page.goto("/");
  await showBox(page, "Movies").uncheck();
  await expect(showBox(page, "Movies")).not.toBeChecked();
  await expect(page.getByRole("heading", { name: "Up next", exact: true })).toBeVisible();
  await expect(section(page, "Movies")).toHaveCount(0);
  await expect(section(page, "Games")).toBeVisible();

  await page.reload();
  await expect(section(page, "Movies")).toHaveCount(0);
  await showBox(page, "Movies").check();
  await expect(showBox(page, "Movies")).toBeChecked();
  await expect(section(page, "Movies")).toBeVisible();
});

test("Start on the dashboard moves an entry to In progress", async ({ page }) => {
  await page.goto("/");
  await rows(section(page, "Movies")).filter({ hasText: QUEUED }).getByRole("button", { name: "Start" }).click();
  await expect(section(page, "Movies")).not.toContainText(QUEUED);
  const current = rows(section(page, "In progress"));
  await expect(current).toHaveCount(2);
  await expect(current.filter({ hasText: QUEUED })).toHaveCount(1);
});

test("books show on the Up next tile as pages, and in a Books Up next card, the radar and In progress", async ({
  page,
  account,
}) => {
  const admin = adminClient();
  const id = () => String(randomInt(10_000_000, 99_999_999));
  const PRINT = "Marrow Lantern Atlas";
  const AUDIO = "Quiet Tern Archive";
  const SOON = "Vesper Ledger";
  const book = (title: string, extra: object) => ({
    provider: "hardcover" as const,
    media_type: "book" as const,
    provider_id: id(),
    title,
    ...extra,
  });
  const { data: items, error } = await admin
    .from("items")
    .insert([
      book(PRINT, { page_count: 1240 }),
      book(AUDIO, { audio_minutes: 600 }),
      book(SOON, { audio_minutes: 120, release_date: day(9) }),
    ])
    .select("id, title");
  if (error) throw error;
  const item = Object.fromEntries(items.map((i) => [i.title, i.id]));
  const entry = (title: string, version: "print" | "audio", status: "backlog" | "in_progress" = "backlog") => ({
    user_id: account.userId,
    item_id: item[title],
    item_media_type: "book" as const,
    book_version: version,
    status,
  });
  const { error: entriesError } = await admin
    .from("library_entries")
    .insert([entry(PRINT, "print"), entry(AUDIO, "audio"), entry(SOON, "audio")]);
  if (entriesError) throw entriesError;

  await page.goto("/");
  await expect(section(page, "Your numbers")).toContainText("1,240 pages to read");
  await expect(section(page, "Your numbers")).toContainText(/about \d+ h to finish/);
  const books = section(page, "Books");
  await expect(rows(books)).toHaveCount(3);
  await expect(rows(books).filter({ hasText: PRINT })).not.toContainText("Audiobook");
  await expect(rows(books).filter({ hasText: `${AUDIO} · Audiobook` })).toHaveCount(1);
  const radar = section(page, "Release radar");
  await expect(rows(radar).filter({ hasText: `${SOON} · Audiobook` })).toContainText("Book");

  await rows(books).filter({ hasText: AUDIO }).getByRole("button", { name: "Start" }).click();
  await expect(rows(section(page, "In progress")).filter({ hasText: AUDIO })).toContainText("Audiobook");
});

test.describe("a dashboard per type", () => {
  const GAME_DONE = "Kestrel Pavilion";
  const GAME_SOON = "Hollow Beacon";
  const EXTRA = ["Plover Annex", "Quince Basin"];

  test("seed a finished game, a coming game and two more queued movies", async ({ account }) => {
    const admin = adminClient();
    const id = () => String(randomInt(10_000_000, 99_999_999));
    const { data: items, error } = await admin
      .from("items")
      .insert([
        { provider: "igdb", media_type: "game", provider_id: id(), title: GAME_DONE },
        { provider: "igdb", media_type: "game", provider_id: id(), title: GAME_SOON, release_date: day(12) },
        ...EXTRA.map((title) => ({ provider: "tmdb" as const, media_type: "movie" as const, provider_id: id(), title })),
      ])
      .select("id, title");
    if (error) throw error;
    const item = Object.fromEntries(items.map((i) => [i.title, i.id]));
    const { data: entries, error: entryError } = await admin
      .from("library_entries")
      .insert([
        { user_id: account.userId, item_id: item[GAME_DONE], item_media_type: "game" as const, status: "finished" as const },
        { user_id: account.userId, item_id: item[GAME_SOON], item_media_type: "game" as const, status: "backlog" as const },
        ...EXTRA.map((title) => ({
          user_id: account.userId,
          item_id: item[title],
          item_media_type: "movie" as const,
          status: "backlog" as const,
        })),
      ])
      .select("id, item_id");
    if (entryError) throw entryError;
    const done = entries.find((e) => e.item_id === item[GAME_DONE])!;
    const { error: stampError } = await admin
      .from("library_entries")
      .update({ finished_at: new Date(Date.now() - 864e5 / 2).toISOString() })
      .eq("id", done.id);
    if (stampError) throw stampError;
  });

  test("All keeps the home page as it was, with a tab set on top", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: /^All \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: /^All \(\d+\)$/ })).toHaveAttribute("href", "/");
    await expect(page.getByRole("link", { name: /^Movies \(\d+\)$/ })).toHaveAttribute("href", "/?type=movie");
    // The All card shows the top 3 of a queue.
    await expect(rows(section(page, "Movies"))).toHaveCount(3);
    await expect(rows(section(page, "Recently finished")).filter({ hasText: GAME_DONE })).toHaveCount(1);
  });

  test("a type tab shows that type's numbers, its whole Up next queue, radar and recently finished", async ({ page }) => {
    await page.goto("/?type=movie");
    await expect(page.getByRole("link", { name: /^Movies \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: /^All \(\d+\)$/ })).not.toHaveAttribute("aria-current", "page");

    const numbers = section(page, "Your numbers");
    await expect(numbers).toContainText(/6\s*Up next/);
    await expect(numbers).toContainText(/2\s*In progress/);
    await expect(numbers).toContainText(/2\s*Finished/);

    await expect(section(page, "Games")).toHaveCount(0);
    await expect(section(page, "TV")).toHaveCount(0);
    // The whole queue, in a list that scrolls on its own.
    await expect(rows(section(page, "Movies"))).toHaveCount(6);

    const radar = section(page, "Release radar");
    await expect(rows(radar)).toHaveCount(1);
    await expect(radar).toContainText(FUTURE_MOVIE);
    await expect(radar).not.toContainText(GAME_SOON);
    await expect(radar).not.toContainText(FUTURE_SHOW);

    const finished = section(page, "Recently finished");
    await expect(rows(finished)).toHaveCount(2);
    await expect(finished).not.toContainText(GAME_DONE);

    await page.goto("/?type=game");
    await expect(rows(section(page, "Release radar"))).toHaveCount(1);
    await expect(section(page, "Release radar")).toContainText(GAME_SOON);
    await expect(rows(section(page, "Recently finished"))).toHaveCount(1);
    await expect(section(page, "Recently finished")).toContainText(GAME_DONE);
    await expect(section(page, "Movies")).toHaveCount(0);
  });

  test("a type with nothing says so, and an unknown type falls back to All", async ({ page }) => {
    await page.goto("/?type=other");
    await expect(page.getByRole("link", { name: /^Other \(0\)$/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Up next" })).toHaveCount(0);

    await page.goto("/?type=bogus");
    await expect(page.getByRole("link", { name: /^All \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Nothing here yet.")).toHaveCount(0);
    await expect(section(page, "Your numbers")).toBeVisible();
  });

  test("a type tab shows the spotlight with stats, Up next, radar and Recommended", async ({ page }) => {
    await page.goto("/?type=movie");
    const spotlight = section(page, "In progress");
    await expect(rows(spotlight)).toHaveCount(2);
    const busy = rows(spotlight).filter({ hasText: BUSY });
    await expect(busy).toContainText("Time to finish: 1 h 30 min");
    await expect(busy.getByRole("link", { name: BUSY, exact: true })).toHaveAttribute("href", /^\/library\/item\/[0-9a-f-]{36}$/);
    // Up next holds the type's queue, reorderable.
    const upNext = section(page, "Up next");
    await expect(upNext.getByRole("list", { name: "Movies up next", exact: true })).toBeVisible();
    await expect(upNext.getByRole("button", { name: `Drag to reorder ${SECOND}` })).toBeVisible();
    await expect(section(page, "Release radar")).toContainText(FUTURE_MOVIE);
    // Nothing here has a genre yet.
    await expect(section(page, "Recommended")).toContainText("Add a few things and we'll suggest more like them.");

    // At phone width it stacks in that order, with no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("the spotlight shows Started today after Start", async ({ page }) => {
    await page.goto("/?type=movie");
    const movies = page.getByRole("list", { name: "Movies up next", exact: true });
    await rows(movies).filter({ hasText: SECOND }).getByRole("button", { name: "Start" }).click();
    await expect(movies).not.toContainText(SECOND);
    await expect(rows(section(page, "In progress")).filter({ hasText: SECOND })).toContainText("Started today");
  });

  test("a spotlight card opens the panel as a dialog, and Esc goes back to Home", async ({ page }) => {
    await page.goto("/");
    const link = section(page, "In progress").getByRole("link", { name: BUSY, exact: true });
    await hydrated(link);
    await link.click();
    const dialog = page.getByRole("dialog", { name: BUSY });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/library\/item\/[0-9a-f-]{36}$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(`${APP}/`);
    await expect(link).toBeFocused();
  });

  test("All shows the Show boxes and a Reorder link per queue", async ({ page }) => {
    await page.goto("/");
    for (const label of ["Movies", "TV", "Games", "Books", "Other"]) await expect(showBox(page, label)).toBeChecked();
    for (const [label, type] of [
      ["Movies", "movie"],
      ["TV", "show"],
      ["Games", "game"],
      ["Books", "book"],
    ]) {
      const card = section(page, label);
      await expect(rows(card)).not.toHaveCount(0);
      await expect(rows(card).first().getByRole("button", { name: "Start" })).toBeVisible();
      await expect(card.getByRole("link", { name: "Reorder" })).toHaveAttribute("href", `/?type=${type}`);
    }
    // At most the top 3 of a queue.
    await expect(rows(section(page, "Movies"))).toHaveCount(3);
  });

  test("the Up next number on All leaves out hidden queues", async ({ page }) => {
    await page.goto("/");
    const before = await upNextNumber(page);
    // The box's label carries the queue's count: "Movies (5)".
    const label = await showBox(page, "Movies").evaluate((el) => el.closest("label")!.textContent!);
    const movies = Number(label.match(/\((\d+)\)/)![1]);
    expect(movies).toBeGreaterThan(0);
    const number = (n: number) => new RegExp(`(^|\\D)${n}\\s*Up next`);
    await showBox(page, "Movies").uncheck();
    await expect(section(page, "Movies")).toHaveCount(0);
    await expect(section(page, "Your numbers")).toContainText(number(before - movies));
    // The type tab still counts its own queue.
    await page.goto("/?type=movie");
    await expect(section(page, "Your numbers")).toContainText(number(movies));
    await page.goto("/");
    await showBox(page, "Movies").check();
    await expect(section(page, "Your numbers")).toContainText(number(before));
  });

  test("a recommendation added from Home returns to Home", async ({ page, account }) => {
    const admin = adminClient();
    const { data: item, error } = await admin
      .from("items")
      .insert({ provider: "tmdb", media_type: "movie", provider_id: String(randomInt(10_000_000, 99_999_999)), title: "Gloam Vestry", genres: ["Horror"] })
      .select("id")
      .single();
    if (error) throw error;
    const { error: entryError } = await admin
      .from("library_entries")
      .insert({ user_id: account.userId, item_id: item.id, item_media_type: "movie" });
    if (entryError) throw entryError;

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const recs = section(page, "Recommended");
    const horror = recs.getByRole("region", { name: "Horror films you might like", exact: true });
    await expect(horror).toBeVisible(SLOW);
    // A row scrolls inside itself; the page never scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Wicker Stair is the stub's discover result that it also has details for (Add imports it).
    const title = "Wicker Stair";
    const card = rows(horror).filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    await card.getByRole("button", { name: "Add" }).click();
    await expect(page).toHaveURL(`${APP}/`);
    await expect(section(page, "Recommended")).toBeVisible();
    // Now in the library, so it leaves the row.
    await expect(horror).toBeVisible(SLOW);
    await expect(card).toHaveCount(0);
    const { data } = await admin
      .from("library_entries")
      .select("id, items!inner(title)")
      .eq("user_id", account.userId)
      .eq("items.title", title);
    expect(data).toHaveLength(1);
  });

  test("Not interested works on Home's rows too, and the film stays gone", async ({ page, account }) => {
    await page.goto("/?type=movie");
    const horror = section(page, "Recommended").getByRole("region", { name: "Horror films you might like", exact: true });
    await expect(horror).toBeVisible(SLOW);
    const cinder = rows(horror).filter({ has: page.getByRole("heading", { name: "Cinder Well", exact: true }) });
    await cinder.getByRole("button", { name: "Not interested in Cinder Well", exact: true }).click();
    // Out of the row at once, with an Undo under the row's title.
    await expect(cinder).toHaveCount(0);
    await expect(horror.getByRole("status")).toHaveText("Cinder Well hidden");
    await expect(horror.getByRole("button", { name: "Undo hiding Cinder Well", exact: true })).toBeVisible();
    // The slot changes before the save lands: wait for the row in the database before reloading.
    await expect
      .poll(async () => {
        const { data, error } = await adminClient()
          .from("dismissed_suggestions")
          .select("provider_id")
          .eq("user_id", account.userId);
        if (error) throw error;
        return data.map((d) => d.provider_id);
      })
      .toEqual(["9304"]);

    await page.reload();
    await expect(horror).toBeVisible(SLOW);
    await expect(cinder).toHaveCount(0);
  });

  test("Recommended says so when no row comes back", async ({ page, account }) => {
    // The Games tab's only genre is the stub's "recs-down", whose IGDB request fails.
    const admin = adminClient();
    const { data: item, error } = await admin
      .from("items")
      .insert({ provider: "igdb", media_type: "game", provider_id: String(randomInt(10_000_000, 99_999_999)), title: "Gannet Sluice", genres: ["recs-down"] })
      .select("id")
      .single();
    if (error) throw error;
    const { error: entryError } = await admin
      .from("library_entries")
      .insert({ user_id: account.userId, item_id: item.id, item_media_type: "game" });
    if (entryError) throw entryError;

    await page.goto("/?type=game");
    const recs = section(page, "Recommended");
    await expect(recs.getByText("Suggestions are unavailable right now.")).toBeVisible(SLOW);
    await expect(recs.getByRole("heading", { name: /recs-down/ })).toHaveCount(0);
    // Movies still have rows, and no such line.
    await page.goto("/?type=movie");
    await expect(section(page, "Recommended").getByRole("region", { name: "Horror films you might like", exact: true })).toBeVisible(SLOW);
    await expect(page.getByText("Suggestions are unavailable right now.")).toBeHidden();
  });
});
