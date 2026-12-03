import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { entry, tile } from "./library-helpers";
import { adminClient } from "./local-supabase";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

const APP = "http://localhost:3100";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>>; userId: string };

// A fresh user, signed in once per worker (local Auth rate-limits sign-in emails).
// The tests build on one library, in order. Titles come from the stub's
// "watchfix" search (e2e/fixtures/tmdb-search-watch.json), plus Harbour of Glass
// for the spoiler rule and Clockwork Lighthouse for IGDB's summary.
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

// Poster and provider-logo URLs point at the real image CDNs; never let the browser fetch them.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/(image\.tmdb\.org|images\.igdb\.com)\//, (route) => route.abort());
});

const MOVIES = ["Marlow Tideline", "Pewter Almanac", "Quillon Harbour"] as const;
const SHOW = "Ostrander Reach";
const GAME = "Clockwork Lighthouse";
const STORYLINE = "STORYLINE-CANARY-the-keeper-was-the-lighthouse-all-along";

function result(page: Page, title: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

/** The stub's watchfix results, with Books hidden so Hardcover isn't asked. */
async function searchWatchfix(page: Page) {
  await page.goto("/search?q=watchfix&exclude=book");
  await expect(result(page, MOVIES[0])).toBeVisible();
}

async function addResult(page: Page, title: string) {
  await result(page, title).getByRole("button", { name: "Add", exact: true }).click();
  await expect(result(page, title).getByRole("button", { name: "In your library" })).toBeVisible();
}

/** The panel page of a tracked item, found through its tile in My library. */
async function openPanelPage(page: Page, title: string, type?: string) {
  await page.goto(type ? `/library?type=${type}` : "/library");
  const href = await tile(page, title).getAttribute("href");
  expect(href).toMatch(/^\/library\/item\//);
  await page.goto(href!);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return href!;
}

test("panel shows the movie synopsis and where to watch in United Kingdom, with JustWatch credit", async ({ page }) => {
  await searchWatchfix(page);
  for (const title of MOVIES) await addResult(page, title);

  await openPanelPage(page, "Marlow Tideline");
  await expect(page.getByText("Invented synopsis for Marlow Tideline.")).toBeVisible();

  const where = page.getByRole("region", { name: "Where to watch in United Kingdom" });
  await expect(where).toBeVisible();
  await expect(where.getByRole("link", { name: "change region and streaming services" })).toHaveAttribute("href", "/settings");
  await expect(where.locator("dt")).toHaveText(["Stream", "Rent", "Buy"]);
  await expect(where.getByText("Invented Stream", { exact: true })).toBeVisible();
  await expect(where.getByText("Invented Rentals", { exact: true })).toBeVisible();
  await expect(where.getByText("Invented Store", { exact: true })).toBeVisible();
  // No services saved yet, so nothing is marked as the user's.
  await expect(where.getByText("Yours", { exact: true })).toHaveCount(0);
  await expect(where.getByRole("link", { name: /^Open the full list on JustWatch/ })).toHaveAttribute(
    "href",
    "https://www.themoviedb.org/movie/9601/watch?locale=GB",
  );
  await expect(where.getByText("Streaming data from JustWatch")).toBeVisible();
});

test("a game's summary shows and its storyline never does", async ({ page }) => {
  await searchWatchfix(page);
  await addResult(page, GAME);

  const href = await openPanelPage(page, GAME);
  await expect(page.getByText("Invented summary of the clockwork lighthouse.")).toBeVisible();
  // A game has no where-to-watch section.
  await expect(page.getByRole("region", { name: /^Where to watch/ })).toHaveCount(0);

  expect(await page.content()).not.toContain(STORYLINE);
  // The raw server HTML (including the streamed payload), not just the DOM.
  const html = await (await page.request.get(href)).text();
  expect(html).toContain("Invented summary of the clockwork lighthouse.");
  expect(html).not.toContain(STORYLINE);
});

test("a later season's synopsis is hidden until Show it", async ({ page }) => {
  await page.goto("/search/show/9101");
  for (const n of [1, 2, 3]) await page.getByRole("checkbox", { name: new RegExp(`^Season ${n} `) }).check();
  await page.getByRole("button", { name: "Add seasons" }).click();
  await expect(page).toHaveURL(/added=1/);

  const href = await openPanelPage(page, "Harbour of Glass");
  // Season 1 Finished: season 1 and the next one are plain, season 3 is folded away.
  await entry(page, "Season 1").getByRole("button", { name: "Finish", exact: true }).click();
  await expect(entry(page, "Season 1")).toContainText("Finished");

  const hiddenCopy = "Synopsis hidden to avoid spoilers. Show it";
  await expect(entry(page, "Season 2").getByText("SPOILER-OVERVIEW-2")).toBeVisible();
  await expect(entry(page, "Season 2").getByText(hiddenCopy)).toHaveCount(0);

  const season3 = entry(page, "Season 3");
  const details = season3.locator("details").filter({ hasText: hiddenCopy });
  await expect(details).toHaveCount(1);
  await expect(details).not.toHaveJSProperty("open", true);
  await expect(details.getByText(hiddenCopy)).toBeVisible();
  await expect(season3.getByText("SPOILER-OVERVIEW-3")).toBeHidden();

  await details.getByText(hiddenCopy).click();
  await expect(season3.getByText("SPOILER-OVERVIEW-3")).toBeVisible();

  // A reload folds it away again.
  await page.goto(href);
  await expect(entry(page, "Season 3").getByText("SPOILER-OVERVIEW-3")).toBeHidden();
  await expect(entry(page, "Season 3").getByText(hiddenCopy)).toBeVisible();
});

test("Settings saves services; Movies 'On my services' keeps rent-only with a Rent chip and drops buy-only", async ({ page }) => {
  // Nothing saved yet: the filter is a link to Settings.
  await page.goto("/?type=movie");
  await expect(page.getByRole("link", { name: "Pick your services" })).toHaveAttribute("href", "/settings");
  await expect(page.getByRole("link", { name: "On my services" })).toHaveCount(0);

  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Streaming services" });
  await expect(section).toBeVisible();
  const country = section.getByLabel("Country");
  await expect(country).toHaveValue("GB");
  // The catalogue's countries, by name; Germany is there, the fixture's other regions too.
  await expect(country.locator("option", { hasText: "Germany" })).toHaveCount(1);
  // Only the saved country's services are offered.
  await expect(section.getByRole("checkbox")).toHaveCount(3);
  await expect(section.getByRole("checkbox", { name: "Invented Fernsehen" })).toHaveCount(0);
  for (const name of ["Invented Stream", "Invented Rentals", "Invented Store"]) {
    await section.getByRole("checkbox", { name }).check();
  }
  await section.getByRole("button", { name: "Save streaming services" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  for (const name of ["Invented Stream", "Invented Rentals", "Invented Store"]) {
    await expect(page.getByRole("region", { name: "Streaming services" }).getByRole("checkbox", { name })).toBeChecked();
  }

  // The panel now marks the user's services.
  await openPanelPage(page, "Marlow Tideline");
  const where = page.getByRole("region", { name: "Where to watch in United Kingdom" });
  await expect(where.getByText("Yours", { exact: true })).toHaveCount(3);

  // Home, Movies: all three are queued.
  await page.goto("/?type=movie");
  const queue = page.getByRole("list", { name: "Movies up next", exact: true });
  await expect(queue.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("link", { name: "On my services" }).click();
  await expect(page).toHaveURL(/services=1/);

  // The filtered queue is a plain list (no Move buttons), so find it by its region.
  const filtered = page.getByRole("region", { name: "Up next", exact: true });
  await expect(filtered.getByRole("listitem")).toHaveCount(2);
  await expect(filtered.getByRole("link", { name: "Marlow Tideline" })).toBeVisible();
  await expect(filtered.getByRole("link", { name: "Pewter Almanac" })).toBeVisible();
  await expect(filtered.getByRole("link", { name: "Quillon Harbour" })).toHaveCount(0);
  // Only the rent-only movie carries the chip.
  await expect(filtered.getByText("Rent", { exact: true })).toHaveCount(1);
  await expect(filtered.getByRole("listitem").filter({ hasText: "Pewter Almanac" }).getByText("Rent", { exact: true })).toBeVisible();
  await expect(page.getByText("Showing 2 of 3. Clear the filter to reorder.")).toBeVisible();
  // A subset can't be reordered.
  await expect(page.getByRole("button", { name: /^Move/ })).toHaveCount(0);

  // The parameter means nothing on All; Show all clears it.
  await page.goto("/?services=1");
  await expect(page.getByText(/Clear the filter to reorder/)).toHaveCount(0);
  await page.goto("/?type=movie&services=1");
  await page.getByRole("link", { name: "Show all" }).click();
  await expect(page).not.toHaveURL(/services=1/);
  await expect(page.getByRole("list", { name: "Movies up next", exact: true }).getByRole("listitem")).toHaveCount(3);
});

test("New seasons offers season N of a followed show: Add puts it in Up next, Skip removes it", async ({ page }) => {
  // Follow the show through season 1 only. Season 2 has no date, season 3 airs in 2099.
  await page.goto("/search/show/9701");
  await page.getByRole("checkbox", { name: /^Season 1 / }).check();
  await page.getByRole("button", { name: "Add seasons" }).click();
  await expect(page).toHaveURL(/added=1/);

  for (const path of ["/", "/?type=show"]) {
    await page.goto(path);
    const section = page.getByRole("region", { name: "New seasons", exact: true });
    await expect(section).toBeVisible();
    await expect(section.getByRole("listitem")).toHaveCount(2);
  }

  const section = page.getByRole("region", { name: "New seasons", exact: true });
  const season2 = section.getByRole("listitem").filter({ hasText: "Season 2" });
  const season3 = section.getByRole("listitem").filter({ hasText: "Season 3" });
  await expect(season2).toContainText("Date not announced");
  await expect(season3).toContainText("Airs");
  await expect(season3).toContainText("2099");

  // Skip season 2: it leaves the section, and stays gone after a reload.
  await season2.getByRole("button", { name: "Skip" }).click();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section.getByRole("listitem").filter({ hasText: "Season 2" })).toHaveCount(0);
  await page.reload();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section).toContainText("Season 3");

  // Add season 3: it joins the TV queue, and with nothing left the section goes.
  await season3.getByRole("button", { name: "Add to Up next" }).click();
  await expect(page.getByRole("region", { name: "New seasons", exact: true })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "TV up next", exact: true }).getByRole("link", { name: /Ostrander Reach.*Season 3/ })).toBeVisible();
  // Skipping added nothing: the show has seasons 1 and 3 only.
  await openPanelPage(page, SHOW, "show");
  await expect(page.getByRole("heading", { level: 2, name: /^Season \d$/ })).toHaveText(["Season 1", "Season 3"]);
});

test("a filter with no matches says so, and the other tabs and All ignore services=1", async ({ page, account }) => {
  const admin = adminClient();
  const stamp = Date.now();
  // One queued book and one queued own entry, so Books and Other have a queue to show.
  const { data: items, error } = await admin
    .from("items")
    .insert([
      { provider: "hardcover", media_type: "book", provider_id: `watchfix-${stamp}`, title: "Fernwick Ledger" },
      { provider: "manual", media_type: "other", provider_id: crypto.randomUUID(), title: "Gorse Cabinet", owner_id: account.userId },
    ])
    .select("id, title, media_type");
  if (error) throw error;
  const { error: entryError } = await admin.from("library_entries").insert(
    items.map((i) => ({
      user_id: account.userId,
      item_id: i.id,
      item_media_type: i.media_type,
      status: "backlog" as const,
      ...(i.media_type === "book" ? { book_version: "print" as const } : {}),
    })),
  );
  if (entryError) throw entryError;

  // TV: no queued show has provider data, so nothing matches the saved services.
  await page.goto("/?type=show");
  const tvQueue = page.getByRole("list", { name: "TV up next", exact: true }).getByRole("listitem");
  await expect(tvQueue.first()).toBeVisible();
  const total = await tvQueue.count();
  await page.goto("/?type=show&services=1");
  await expect(page.getByText(`Showing 0 of ${total}. Clear the filter to reorder.`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Show all" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Move/ })).toHaveCount(0);

  // Games, Books and Other have no filter: the parameter is ignored and the queue renders as usual.
  for (const [type, title] of [
    ["game", GAME],
    ["book", "Fernwick Ledger"],
    ["other", "Gorse Cabinet"],
  ] as const) {
    await page.goto(`/?type=${type}&services=1`);
    const queue = page.getByRole("region", { name: "Up next", exact: true });
    await expect(queue.getByRole("link", { name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: "On my services" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Show all" })).toHaveCount(0);
    await expect(page.getByText(/Clear the filter to reorder/)).toHaveCount(0);
  }

  // All ignores it too, and still renders the whole queue.
  await page.goto("/?services=1");
  await expect(page.getByText(/Clear the filter to reorder/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "On my services" })).toHaveCount(0);
  const queue = page.getByRole("region", { name: "Up next", exact: true });
  for (const title of ["Marlow Tideline", "Pewter Almanac", "Quillon Harbour"]) {
    await expect(queue.getByRole("link", { name: title })).toBeVisible();
  }
});

test("an item imported before this change has no synopsis or where-to-watch, and one only elsewhere says it's not available", async ({ page, account }) => {
  const admin = adminClient();
  const stamp = Date.now();
  const noData = { overview: null, watch_providers: null };
  const usOnly = { US: { link: null, flatrate: [8], free: [], ads: [], rent: [], buy: [] } };
  const { data: items, error } = await admin
    .from("items")
    .insert([
      { provider: "tmdb", media_type: "movie", provider_id: `${stamp}1`, title: "Hollin Reach", ...noData },
      { provider: "tmdb", media_type: "movie", provider_id: `${stamp}2`, title: "Isling Weir", overview: "Invented only-in-the-US synopsis.", watch_providers: usOnly },
    ])
    .select("id, title");
  if (error) throw error;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert(items.map((i) => ({ user_id: account.userId, item_id: i.id, item_media_type: "movie" as const, status: "backlog" as const })));
  if (entryError) throw entryError;
  const id = (title: string) => items.find((i) => i.title === title)!.id;

  // Nothing imported for it yet: the blocks are left out and the panel is otherwise normal.
  await page.goto(`/library/item/${id("Hollin Reach")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Hollin Reach" })).toBeVisible();
  await expect(entry(page, "Your entry")).toContainText("Up next");
  await expect(entry(page, "Your entry").getByRole("button", { name: "Finish", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Where to watch/ })).toHaveCount(0);
  await expect(page.getByText("Streaming data from JustWatch")).toHaveCount(0);
  await expect(page.getByRole("main").locator("p.text-sm").filter({ hasText: /synopsis/i })).toHaveCount(0);

  // Data for another country only: the section is there and says so.
  await page.goto(`/library/item/${id("Isling Weir")}`);
  await expect(page.getByText("Invented only-in-the-US synopsis.")).toBeVisible();
  const where = page.getByRole("region", { name: "Where to watch in United Kingdom" });
  await expect(where.getByText("Not available to stream in United Kingdom")).toBeVisible();
  await expect(where.locator("dt")).toHaveCount(0);
});

test("adding season 3 alone removes season 2 from New seasons", async ({ page, account }) => {
  const admin = adminClient();
  const { data: show, error } = await admin
    .from("items")
    .insert({ provider: "tmdb", media_type: "show", provider_id: `${Date.now()}3`, title: "Jessamy Strand" })
    .select("id")
    .single();
  if (error) throw error;
  // No dates: undated seasons are offered whatever today is.
  const { data: seasons, error: seasonError } = await admin
    .from("seasons")
    .insert([1, 2, 3].map((n) => ({ show_id: show.id, season_number: n, episode_count: 4, air_date: null })))
    .select("id, season_number");
  if (seasonError) throw seasonError;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: account.userId, season_id: seasons.find((x) => x.season_number === 1)!.id, status: "backlog" as const });
  if (entryError) throw entryError;

  await page.goto("/?type=show");
  const section = page.getByRole("region", { name: "New seasons", exact: true });
  const mine = section.getByRole("listitem").filter({ hasText: "Jessamy Strand" });
  await expect(mine).toHaveCount(2);
  await mine.filter({ hasText: "Season 3" }).getByRole("button", { name: "Add to Up next" }).click();
  await expect(page.getByRole("link", { name: /Jessamy Strand.*Season 3/ }).first()).toBeVisible();
  await expect(section.getByRole("listitem").filter({ hasText: "Jessamy Strand" })).toHaveCount(0);
});

test("Credits names JustWatch", async ({ page }) => {
  await page.goto("/credits");
  await expect(page.getByText("Streaming availability comes from JustWatch.")).toBeVisible();
  await expect(page.getByRole("link", { name: "JustWatch", exact: true })).toHaveAttribute("href", "https://www.justwatch.com");
});
