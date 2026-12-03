import { randomBytes, randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { adminClient } from "./local-supabase";
import { closeDialog, grid, openTile, tile } from "./library-helpers";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

// An axe scan of every main page at phone and desktop width, plus two checks
// that a scan can't make: the phone's bottom bar never covers the last control,
// and reduced motion turns transitions off. Rows are made directly in the
// database for a fresh user; every title is invented and unique to this file.

const APP = "http://localhost:3100";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>>; userId: string; username: string };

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
      await provide({ state, userId: data.id, username });
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => provide(account.state),
});
test.describe.configure({ mode: "serial" });

// Poster URLs point at the real image CDNs; never let the browser fetch them.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/(image\.tmdb\.org|images\.igdb\.com)\//, (route) => route.abort());
});

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

const MOVIE_QUEUED = "Fenwick Lantern";
const MOVIE_SECOND = "Orrin Hollow";
const GAME_QUEUED = "Vesper Quarry";
const SHOW = "Thistle Gantry";
const BUSY = "Larch Meridian";
const FUTURE_MOVIE = "Opal Causeway";
const FINISHED = "Sedge Almanac";
// 120 characters or more, in progress, so it shows in the spotlight, the grid and the panel.
const LONG_TITLE = `Quillfeather ${"Moonlit".repeat(6)} and the Unreasonably Extended Chronicle of the Wandering Cartographers Guild`;
const LIST = "Invented Quiet Evenings";
// A followed show with a later season not yet added, for Home's New seasons.
const NEW_SEASONS_SHOW = "Rushlight Terrace";
// Where MOVIE_QUEUED can be watched (GB), with provider ids from e2e/fixtures/tmdb-watch-providers.json.
const WATCH_PROVIDERS = {
  GB: { link: "https://www.themoviedb.org/movie/1/watch?locale=GB", flatrate: [8], free: [], ads: [], rent: [337], buy: [2] },
};

// The seeded list's id, for /lists/{id}.
let listId = "";
// Item and entry ids by title, for the panel pages.
const itemIds: Record<string, string> = {};
const entryIds: Record<string, string> = {};

async function seedLibrary(userId: string) {
  const admin = adminClient();
  const id = () => String(randomInt(10_000_000, 99_999_999));
  const movie = (title: string, runtime_minutes: number | null, release_date: string | null = null, extra: object = {}) => ({
    provider: "tmdb" as const,
    media_type: "movie" as const,
    provider_id: id(),
    title,
    runtime_minutes,
    release_date,
    ...extra,
  });
  const { data: items, error } = await admin
    .from("items")
    .insert([
      movie(MOVIE_QUEUED, 100, null, { overview: "An invented synopsis.", watch_providers: WATCH_PROVIDERS }),
      movie(MOVIE_SECOND, 90),
      movie(BUSY, 95),
      movie(FUTURE_MOVIE, null, day(20)),
      movie(FINISHED, 80),
      movie(LONG_TITLE, 100),
      { provider: "igdb", media_type: "game", provider_id: id(), title: GAME_QUEUED },
      { provider: "tmdb", media_type: "show", provider_id: id(), title: SHOW },
      { provider: "tmdb", media_type: "show", provider_id: id(), title: NEW_SEASONS_SHOW },
    ])
    .select("id, title");
  if (error) throw error;
  const item = Object.fromEntries(items.map((i) => [i.title, i.id]));
  Object.assign(itemIds, item);
  const { data: seasons, error: seasonError } = await admin
    .from("seasons")
    .insert([
      { show_id: item[SHOW], season_number: 1, episode_count: 8, runtime_minutes: 360, air_date: day(-100), overview: "Invented season one synopsis." },
      { show_id: item[SHOW], season_number: 2, episode_count: 8, runtime_minutes: 360, air_date: day(5), overview: "Invented season two synopsis." },
      { show_id: item[NEW_SEASONS_SHOW], season_number: 1, episode_count: 6, runtime_minutes: 300, air_date: day(-200) },
      { show_id: item[NEW_SEASONS_SHOW], season_number: 2, episode_count: 6, runtime_minutes: null, air_date: day(10) },
    ])
    .select("id, show_id, season_number");
  if (seasonError) throw seasonError;
  const season = (n: number, showTitle = SHOW) =>
    seasons.find((s) => s.show_id === item[showTitle] && s.season_number === n)!.id;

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
      entry(MOVIE_QUEUED, "movie", { up_next_position: 1 }),
      entry(MOVIE_SECOND, "movie", { up_next_position: 2 }),
      entry(GAME_QUEUED, "game", { up_next_position: 1 }),
      entry(BUSY, "movie", { status: "in_progress" }),
      entry(FUTURE_MOVIE, "movie"),
      entry(FINISHED, "movie", { status: "finished" }),
      entry(LONG_TITLE, "movie", { status: "in_progress" }),
      { user_id: userId, season_id: season(1), status: "backlog" as const, up_next_position: 1 },
      { user_id: userId, season_id: season(2), status: "backlog" as const },
      { user_id: userId, season_id: season(1, NEW_SEASONS_SHOW), status: "backlog" as const },
    ])
    .select("id, item_id");
  if (entriesError) throw entriesError;
  for (const e of entries) {
    const title = Object.keys(item).find((t) => item[t] === e.item_id);
    if (title) entryIds[title] = e.id;
  }
  // Only the service role can write finished_at.
  const finished = entries.find((e) => e.item_id === item[FINISHED])!;
  const { error: stampError } = await admin
    .from("library_entries")
    .update({ finished_at: new Date(Date.now() - 864e5).toISOString() })
    .eq("id", finished.id);
  if (stampError) throw stampError;
  // Saved streaming services (GB; Invented Stream and Invented Rentals), for Settings and the filter.
  const { error: watchError } = await admin
    .from("user_watch_services")
    .insert({ user_id: userId, region: "GB", provider_ids: [8, 337] });
  if (watchError) throw watchError;
  // A pinned genre, so /settings has a Remove and an empty search has a recommendation row.
  const { error: pinError } = await admin.from("user_genre_pins").insert({ user_id: userId, media_type: "movie", genre: "Horror" });
  if (pinError) throw pinError;
  // A public list holding two entries, so /lists, /lists/{id} and the profile have one.
  const { data: list, error: listError } = await admin.from("lists").insert({ user_id: userId, name: LIST }).select("id").single();
  if (listError) throw listError;
  listId = list.id;
  const { error: listEntriesError } = await admin.from("list_entries").insert(
    entries.slice(0, 2).map((e, i) => ({ list_id: list.id, entry_id: e.id, position: i + 1 })),
  );
  if (listEntriesError) throw listEntriesError;
}

const SIZES = [
  { name: "390", width: 390, height: 844 },
  { name: "1280", width: 1280, height: 800 },
] as const;

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

for (const size of SIZES) {
  test(`signed-out home and sign-in have no axe violations at ${size.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: APP,
      viewport: { width: size.width, height: size.height },
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "upnext" })).toBeVisible();
    await scan(page);
    await page.goto("/login");
    await expect(page.getByLabel("Email")).toBeVisible();
    await scan(page);
    await context.close();
  });
}

test("seed the library", async ({ account }) => {
  await seedLibrary(account.userId);
});

for (const size of SIZES) {
  test.describe(`at ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test(`home on All, with every section, has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/");
      for (const name of ["In progress", "Up next", "Release radar", "Recommended", "Recently finished"]) {
        await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
      }
      await expect(page.locator("[data-recs-loading]")).toHaveCount(0, { timeout: 30_000 });
      await scan(page);
      await noSidewaysScroll(page);
    });

    test(`home on a type tab, with every section, has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/?type=movie");
      await expect(page.getByRole("link", { name: /^Movies \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
      for (const name of ["In progress", "Up next", "Release radar", "Recommended", "Recently finished"]) {
        await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
      }
      await expect(page.getByRole("list", { name: "Movies up next", exact: true })).toBeVisible();
      await expect(page.locator("[data-recs-loading]")).toHaveCount(0, { timeout: 30_000 });
      await scan(page);
      await noSidewaysScroll(page);
      await page.goto("/?type=game");
      await expect(page.getByRole("link", { name: /^Games \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
      await scan(page);
      await page.goto("/?type=book");
      await expect(page.getByText("Nothing here yet.")).toBeVisible();
      await scan(page);
    });

    test(`search results have no axe violations at ${size.name}`, async ({ page }) => {
      const term = `lantern ${randomBytes(3).toString("hex")}`;
      await page.goto(`/search?q=${encodeURIComponent(term)}`);
      await expect(page.getByRole("button", { name: "Add" }).first()).toBeVisible();
      await scan(page);
    });

    test(`an empty search with recommendation rows has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/search");
      await expect(page.getByRole("region", { name: "Horror films you might like" })).toBeVisible({ timeout: 30_000 });
      await expect(page.locator("[data-recs-loading]")).toHaveCount(0, { timeout: 30_000 });
      await scan(page);
      // The row scrolls inside itself; the page never scrolls sideways.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test(`settings has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/settings");
      await expect(page.getByRole("button", { name: "Remove Horror" })).toBeVisible();
      await scan(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test(`the panel with providers and a hidden synopsis has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto(`/library/item/${itemIds[MOVIE_QUEUED]}`);
      await expect(page.getByText("An invented synopsis.")).toBeVisible();
      const where = page.getByRole("region", { name: "Where to watch in United Kingdom" });
      await expect(where.getByText("Yours", { exact: true })).toHaveCount(2);
      await scan(page);
      await noSidewaysScroll(page);
      await page.goto(`/library/item/${itemIds[SHOW]}`);
      // Nothing reached yet: season 1 reads plainly, season 2 sits behind the fold.
      await expect(page.getByText("Invented season one synopsis.")).toBeVisible();
      const hidden = page.getByText("Synopsis hidden to avoid spoilers. Show it");
      await expect(hidden).toBeVisible();
      await scan(page);
      await hidden.click();
      await expect(page.getByText("Invented season two synopsis.")).toBeVisible();
      await scan(page);
      await noSidewaysScroll(page);
    });

    test(`settings with streaming services has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/settings");
      const section = page.getByRole("region", { name: "Streaming services" });
      await expect(section.getByRole("checkbox", { name: "Invented Stream" })).toBeChecked();
      await expect(section.getByRole("checkbox", { name: "Invented Store" })).not.toBeChecked();
      await scan(page);
      await noSidewaysScroll(page);
    });

    test(`home on TV with New seasons has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/?type=show");
      const section = page.getByRole("region", { name: "New seasons", exact: true });
      await expect(section).toBeVisible();
      await expect(section.getByText(NEW_SEASONS_SHOW)).toBeVisible();
      await expect(page.locator("[data-recs-loading]")).toHaveCount(0, { timeout: 30_000 });
      await scan(page);
      await noSidewaysScroll(page);
      // The Movies queue filtered to the saved services.
      await page.goto("/?type=movie&services=1");
      await expect(page.getByText(/^Showing \d+ of \d+\. Clear the filter to reorder\.$/)).toBeVisible();
      await scan(page);
    });

    test(`a public profile has no axe violations at ${size.name}`, async ({ page, account }) => {
      await page.goto(`/u/${account.username}`);
      await expect(page.getByRole("heading", { level: 1, name: account.username })).toBeVisible();
      await expect(page.getByRole("link", { name: LIST, exact: true })).toBeVisible();
      await scan(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test(`lists and a list have no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/lists");
      await expect(page.getByRole("link", { name: LIST, exact: true })).toBeVisible();
      await scan(page);
      await page.goto(`/lists/${listId}`);
      await expect(page.getByRole("heading", { level: 1, name: LIST })).toBeVisible();
      await scan(page);
    });

    test(`the season picker has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/search/show/9101");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await scan(page);
    });

    test(`my library on All has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/library");
      await expect(grid(page)).toBeVisible();
      await expect(tile(page, MOVIE_QUEUED)).toBeVisible();
      await scan(page);
      await noSidewaysScroll(page);
    });

    test(`my library on a type tab has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/library?type=game");
      await expect(page.getByRole("link", { name: /^Games \(\d+\)$/ })).toHaveAttribute("aria-current", "page");
      await expect(tile(page, GAME_QUEUED)).toBeVisible();
      await scan(page);
      await page.goto("/library?type=book");
      await expect(page.getByText("Nothing here yet.")).toBeVisible();
      await scan(page);
    });

    test(`the panel as a page has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto(`/library/item/${itemIds[SHOW]}`);
      await expect(page.getByRole("heading", { level: 1, name: SHOW })).toBeVisible();
      await scan(page);
      await noSidewaysScroll(page);
      await page.goto(`/library/item/${itemIds[BUSY]}?remove=${entryIds[BUSY]}`);
      await expect(page.getByRole("button", { name: "Remove", exact: true })).toBeVisible();
      await scan(page);
      await page.goto(`/library/item/${itemIds[LONG_TITLE]}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await noSidewaysScroll(page);
    });

    test(`the panel as a dialog has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/library");
      const dialog = await openTile(page, MOVIE_QUEUED);
      await expect(dialog.getByRole("heading", { level: 2, name: MOVIE_QUEUED })).toBeVisible();
      await scan(page);
      await closeDialog(page);
      const showDialog = await openTile(page, SHOW);
      await expect(showDialog.getByRole("heading", { level: 2, name: SHOW })).toBeVisible();
      await scan(page);
      await closeDialog(page);
      const longDialog = await openTile(page, LONG_TITLE);
      await expect(longDialog.getByRole("heading", { level: 2, name: LONG_TITLE })).toBeVisible();
      await scan(page);
    });

    test(`a 120-character title never scrolls the page sideways at ${size.name}`, async ({ page }) => {
      for (const path of ["/library", "/", "/?type=movie"]) {
        await page.goto(path);
        await expect(page.getByText(LONG_TITLE).first()).toBeVisible();
        await noSidewaysScroll(page);
      }
    });

    test(`credits has no axe violations at ${size.name}`, async ({ page }) => {
      await page.goto("/credits");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await scan(page);
      // A short page fits the viewport: the sidebar must not add a phantom scroll below the header.
      if (size.name === "1280") {
        const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
        expect(scrollHeight).toBeLessThanOrEqual(size.height);
      }
    });
  });
}

test.describe("desktop sidebar", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the nav sits in the row beside the content, with no phantom scroll", async ({ page }) => {
    await page.goto("/credits");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav).toBeVisible();
    const result = await page.evaluate(() => {
      const navEl = document.querySelector("nav[aria-label='Main']")!;
      const main = document.querySelector("main")!;
      return {
        position: getComputedStyle(navEl).position,
        navRight: navEl.getBoundingClientRect().right,
        mainLeft: main.getBoundingClientRect().left,
        scrollHeight: document.documentElement.scrollHeight,
      };
    });
    expect(result.position).not.toBe("fixed");
    expect(result.mainLeft).toBeGreaterThanOrEqual(result.navRight);
    expect(result.scrollHeight).toBeLessThanOrEqual(800);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the bottom bar never covers the last control", async ({ page }) => {
    await page.goto("/library");
    await expect(grid(page)).toBeVisible();
    const result = await page.evaluate(() => {
      // The last control on the page outside the bar: the footer's Credits link sits after `main`,
      // so it is what the bar would cover first.
      const focusable = [
        ...document.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.closest("nav") && el.getClientRects().length > 0);
      const last = focusable[focusable.length - 1];
      last.focus();
      // The worst case: scrolled as far down as the page goes, where the bar sits over whatever is last.
      window.scrollTo(0, document.documentElement.scrollHeight);
      const box = last.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return {
        focused: document.activeElement === last,
        hit: !!top && (top === last || last.contains(top)),
        inNav: !!top?.closest("nav"),
      };
    });
    expect(result.focused).toBe(true);
    expect(result.inNav).toBe(false);
    expect(result.hit).toBe(true);
  });
});

test("reduced motion turns transitions off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const card = page.getByRole("region", { name: "Movies" }).getByRole("listitem").first();
  await expect(card).toBeVisible();
  const durations = (el: Element) =>
    [el, ...el.querySelectorAll("*")].map((e) => getComputedStyle(e).transitionDuration);
  const off = await card.evaluate(durations);
  expect(off.every((d) => d.split(",").every((x) => x.trim() === "0s"))).toBe(true);
  // Without the preference the card does animate, so the check above means something.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const on = await card.evaluate(durations);
  expect(on.some((d) => d.split(",").some((x) => x.trim() !== "0s"))).toBe(true);
});
