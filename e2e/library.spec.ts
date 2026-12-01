import { randomInt, randomUUID } from "node:crypto";
import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { adminClient } from "./local-supabase";
import { closeDialog, entry, grid, openTile, tile } from "./library-helpers";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

const APP = "http://localhost:3100";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>>; username: string };

// A fresh user per run (so the library starts empty), signed in once per worker
// (local Auth rate-limits sign-in emails). Every test here runs in that one
// worker, in order, and each uses its own titles from e2e/fixtures/.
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
      await provide({ state, username });
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => provide(account.state),
});
test.describe.configure({ mode: "default" });

// Poster URLs point at the real image CDNs; never let the browser fetch them.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/(image\.tmdb\.org|images\.igdb\.com)\//, (route) => route.abort());
});

async function search(page: Page, term: string) {
  await page.getByLabel("Search movies, TV, games and books").fill(term);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/[?&]q=/);
}

function result(page: Page, title: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function userId(username: string): Promise<string> {
  const { data, error } = await adminClient().from("profiles").select("id").eq("username", username).single();
  if (error) throw error;
  return data.id;
}

/** Opens a panel's "Progress" disclosure if it isn't open already. */
async function openProgress(scope: Locator | Page) {
  const details = scope.locator('details:has(> summary:text-is("Progress"))');
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) {
    await details.locator("summary").click();
  }
  return details;
}

test("signed-out visitors are sent to sign in", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: APP, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/library");
  await expect(page).toHaveURL("/login");
  await context.close();
});

test("add a movie and two seasons, then finish a season", async ({ page }) => {
  // A fresh user's library is empty.
  await page.goto("/library");
  await expect(page.getByRole("heading", { level: 1, name: "My library" })).toBeVisible();
  await expect(page.getByText("Nothing here yet. Search to add something.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Search", exact: true })).toHaveAttribute(
    "href",
    "/search",
  );

  // Search with games hidden, add the movie.
  await page.goto("/search");
  await page.getByRole("checkbox", { name: "Games" }).check();
  await search(page, "Kestrel");
  await expect(result(page, "Clockwork Lighthouse")).toHaveCount(0);
  await result(page, "Kestrel Morning").getByRole("button", { name: "Add" }).click();
  await expect(result(page, "Kestrel Morning").getByRole("button", { name: "In your library" })).toBeVisible();

  // Add seasons 1 and 2 of the show.
  await result(page, "Harbour of Glass").getByRole("link", { name: "Choose seasons" }).click();
  await page.getByRole("checkbox", { name: "Season 1 · 8 episodes · 2021", exact: true }).check();
  await page.getByRole("checkbox", { name: "Season 2 · 8 episodes · 2022", exact: true }).check();
  await page.getByRole("button", { name: "Add seasons" }).click();
  // The picker returns to the search it came from, with the Games filter kept.
  await expect(page).toHaveURL((url) => url.pathname === "/search" && url.searchParams.get("added") === "1" && url.searchParams.get("q") === "Kestrel" && url.searchParams.getAll("exclude").join() === "game");

  await page.goto("/library");
  await expect(page).toHaveTitle("My library · upnext");
  await expect(page.getByText("Nothing here yet.")).toHaveCount(0);
  // One tile per item, by title; no queue and no status group on the page any more.
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(grid(page).getByRole("listitem")).toHaveCount(2);
  await expect(tile(page, "Harbour of Glass")).toHaveAccessibleName("Harbour of Glass, 2 seasons, Up next");
  await expect(tile(page, "Kestrel Morning")).toHaveAccessibleName("Kestrel Morning, Up next");

  // The movie's panel carries what its row did.
  let dialog = await openTile(page, "Kestrel Morning");
  await expect(dialog).toContainText("Movie");
  await expect(dialog).toContainText("Time to finish: 1 h 44 min");
  await expect(dialog).toContainText("Score 71/100 (321 votes)");
  await expect(entry(dialog, "Your entry")).toContainText("Up next");
  await closeDialog(page);
  await expect(tile(page, "Kestrel Morning")).toBeFocused();

  // Each season is its own entry in the show's panel.
  dialog = await openTile(page, "Harbour of Glass");
  await expect(dialog.getByRole("heading", { level: 2, name: /^Season \d$/ })).toHaveText(["Season 1", "Season 2"]);
  await expect(entry(dialog, "Season 1")).toContainText("Up next");
  await expect(entry(dialog, "Season 2")).toContainText("Up next");

  // Finish season 1: progress reads 1 of 3 (specials and season 3 aren't added, but season 3 counts).
  await entry(dialog, "Season 1").getByRole("button", { name: "Finish", exact: true }).click();
  await expect(entry(dialog, "Season 1")).toContainText("Finished");
  await expect(dialog).toContainText("1 of 3 seasons finished");
  await expect(entry(dialog, "Season 2")).toContainText("Up next");
  await closeDialog(page);
  // The tile follows its most active season: season 2 is still up next.
  await expect(tile(page, "Harbour of Glass")).toHaveAccessibleName("Harbour of Glass, 2 seasons, Up next");

  // It sticks after a reload.
  await page.reload();
  dialog = await openTile(page, "Harbour of Glass");
  await expect(dialog).toContainText("1 of 3 seasons finished");
  await expect(entry(dialog, "Season 1")).toContainText("Finished");
});

test("Watched again counts an extra play once, on movies and on seasons", async ({ page }) => {
  // The first test left the movie in Up next and season 1 of the show Finished.
  await page.goto("/library");
  let dialog = await openTile(page, "Kestrel Morning");
  const mine = entry(dialog, "Your entry");
  await mine.getByRole("button", { name: "Finish", exact: true }).click();
  // A fresh finish is one play: no line yet.
  await expect(mine.getByRole("button", { name: "Watched again" })).toBeVisible();
  await expect(dialog).not.toContainText("times");
  await mine.getByRole("button", { name: "Watched again" }).click();
  await expect(dialog).toContainText("Watched 2 times");
  await closeDialog(page);
  await page.reload();
  dialog = await openTile(page, "Kestrel Morning");
  await expect(dialog).toContainText("Watched 2 times");
  await closeDialog(page);

  // Only Finished entries have the button; a season has its own.
  dialog = await openTile(page, "Harbour of Glass");
  await expect(entry(dialog, "Season 1").getByRole("button", { name: "Watched again" })).toBeVisible();
  await expect(entry(dialog, "Season 2").getByRole("button", { name: "Watched again" })).toHaveCount(0);
  await expect(dialog).not.toContainText("times");
  await entry(dialog, "Season 1").getByRole("button", { name: "Watched again" }).click();
  await expect(dialog).toContainText("Season 1: Watched 2 times");
});

test("Progress lets a show leave a season out of its count, and a repeat save changes nothing", async ({ page }) => {
  // Season 1 of the show is Finished: 1 of 3 (season 3 counts though it isn't added).
  await page.goto("/library");
  const dialog = await openTile(page, "Harbour of Glass");
  await expect(dialog).toContainText("1 of 3 seasons finished");
  // Closed until opened; specials aren't offered.
  await openProgress(dialog);
  await expect(dialog.getByRole("checkbox", { name: /Count this season/ })).toHaveCount(3);
  await expect(dialog.getByRole("checkbox", { name: /Specials/ })).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: /Season 3/ }).uncheck();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toContainText("1 of 2 seasons finished");

  // Open again (the full page, after a reload), it remembers the unticked season; saving the same form again is a no-op.
  await page.reload();
  await expect(page.getByText("1 of 2 seasons finished")).toBeVisible();
  await openProgress(page);
  await expect(page.getByRole("checkbox", { name: /Season 3/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Season 2/ })).toBeChecked();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("1 of 2 seasons finished")).toBeVisible();

  // Ticking it again puts the count back.
  await page.reload();
  await openProgress(page);
  await page.getByRole("checkbox", { name: /Season 3/ }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("1 of 3 seasons finished")).toBeVisible();
});

test("a game shows its time to beat, and Remove takes it out", async ({ page, account }) => {
  await page.goto("/search");
  await search(page, "Clockwork");
  await result(page, "Clockwork Lighthouse").getByRole("button", { name: "Add" }).click();
  await expect(result(page, "Clockwork Lighthouse").getByRole("button", { name: "In your library" })).toBeVisible();

  await page.goto("/library");
  let dialog = await openTile(page, "Clockwork Lighthouse");
  await expect(dialog).toContainText("Game");
  await expect(dialog).toContainText("Time to beat: 12 h (story)");
  await expect(dialog).toContainText("Score 82/100 (44 votes)");

  // Starting it puts its tile first, with the words "In progress".
  await dialog.getByRole("button", { name: "Start", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await closeDialog(page);
  await expect(grid(page).getByRole("listitem").first()).toContainText("In progress");
  await expect(tile(page, "Clockwork Lighthouse")).toHaveAccessibleName("Clockwork Lighthouse, In progress");

  dialog = await openTile(page, "Clockwork Lighthouse");
  await dialog.getByRole("link", { name: "Remove", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page).toHaveURL("/library?type=game");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(tile(page, "Clockwork Lighthouse")).toHaveCount(0);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();

  const { data: items } = await adminClient().from("items").select("id").eq("provider", "igdb").eq("provider_id", "7001");
  const { count } = await adminClient()
    .from("library_entries")
    .select("id", { count: "exact", head: true })
    .eq("user_id", await userId(account.username))
    .in(
      "item_id",
      (items ?? []).map((i) => i.id),
    );
  expect(count).toBe(0);
});

test("a show with only specials has a panel with no progress and no score", async ({ page }) => {
  // Review Focus 5: no seasons numbered 1 or more, no score, no runtimes or dates.
  await page.goto("/search/show/9102");
  await page.getByRole("checkbox", { name: "Specials", exact: true }).check();
  await page.getByRole("button", { name: "Add seasons" }).click();
  await expect(page).toHaveURL("/search?added=1");

  await page.goto("/library");
  await expect(tile(page, "Saltmarsh Specials")).toHaveAccessibleName("Saltmarsh Specials, Specials, Up next");
  const dialog = await openTile(page, "Saltmarsh Specials");
  await expect(dialog).toContainText("No score");
  await expect(dialog.getByRole("progressbar")).toHaveCount(0);
  await expect(dialog).not.toContainText("0 of 0");
  // Pausing the season gives the show a row of its own; still no progress to show.
  await entry(dialog, "Specials").getByRole("button", { name: "Pause", exact: true }).click();
  await expect(entry(dialog, "Specials")).toContainText("Paused");
  await expect(dialog).toContainText("No score");
  await expect(dialog.getByRole("progressbar")).toHaveCount(0);
  await expect(dialog).not.toContainText("0 of 0");
  await closeDialog(page);
  await expect(tile(page, "Saltmarsh Specials")).toHaveAccessibleName("Saltmarsh Specials, Specials, Paused");
});

test("a double-click on Remove removes the entry once, with no error page", async ({ page, account }) => {
  const label = "Season 3 · 6 episodes · 2024";
  await page.goto("/search/show/9101");
  await page.getByRole("checkbox", { name: label, exact: true }).check();
  await page.getByRole("button", { name: "Add seasons" }).click();
  // Opened directly, with no search to return to.
  await expect(page).toHaveURL("/search?added=1");

  await page.goto("/library");
  const dialog = await openTile(page, "Harbour of Glass");
  await entry(dialog, "Season 3").getByRole("link", { name: "Remove", exact: true }).click();
  const season = entry(dialog, "Season 3");
  await expect(season.getByRole("button", { name: "Remove", exact: true })).toBeEnabled(); // hydrated
  await season.getByRole("button", { name: "Remove", exact: true }).dblclick();

  await expect(page).toHaveURL("/library?type=show");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "My library" })).toBeVisible();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.getByText(/This page couldn.t load|Application error/)).toHaveCount(0); // Next's default
  // The show keeps its other seasons.
  await expect(tile(page, "Harbour of Glass")).toHaveAccessibleName(/^Harbour of Glass, 2 seasons, /);

  const admin = adminClient();
  const { data: show } = await admin
    .from("items")
    .select("id")
    .eq("provider", "tmdb")
    .eq("media_type", "show")
    .eq("provider_id", "9101")
    .single();
  const { data: season3 } = await admin.from("seasons").select("id").eq("show_id", show!.id).eq("season_number", 3).single();
  const { count } = await admin
    .from("library_entries")
    .select("id", { count: "exact", head: true })
    .eq("user_id", await userId(account.username))
    .eq("season_id", season3!.id);
  expect(count).toBe(0);
});

test("a very long title wraps and never scrolls the page sideways at 390px", async ({ page, account }) => {
  const title = `Quillfeather ${"Moonlit".repeat(6)} and the Unreasonably Extended Chronicle of the Wandering Cartographers Guild`;
  expect(title.length).toBeGreaterThanOrEqual(120);
  const admin = adminClient();
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "tmdb", media_type: "movie", provider_id: String(randomInt(10_000_000, 99_999_999)), title })
    .select("id")
    .single();
  if (error) throw error;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: await userId(account.username), item_id: item.id, item_media_type: "movie" });
  if (entryError) throw entryError;

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/library");
  await expect(tile(page, title)).toBeVisible();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
  // Three columns on a phone: exactly three tiles on the first row, even with this title in it.
  const tops = await grid(page).getByRole("listitem").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  expect(tops.filter((top) => top === tops[0]).length).toBe(3);
});

test("type tabs show one type, fall back to All, and an empty type says so", async ({ page, account }) => {
  const admin = adminClient();
  const title = `Tabletop Lantern ${randomInt(1000, 9999)}`;
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "igdb", media_type: "game", provider_id: String(randomInt(10_000_000, 99_999_999)), title })
    .select("id")
    .single();
  if (error) throw error;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: await userId(account.username), item_id: item.id, item_media_type: "game" });
  if (entryError) throw entryError;

  // A type tab lists only that type, with the count and aria-current on its tab.
  await page.goto("/library?type=game");
  const tabs = page.getByRole("navigation", { name: "Type" });
  await expect(tabs.getByRole("link", { name: /^Games \(1\)$/ })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: /^All \(\d+\)$/ })).not.toHaveAttribute("aria-current", "page");
  await expect(tile(page, title)).toBeVisible();
  await expect(tile(page, "Kestrel Morning")).toHaveCount(0);

  // The tabs are links: following one lands on its type.
  await tabs.getByRole("link", { name: /^TV \(/ }).click();
  await expect(page).toHaveURL("/library?type=show");
  await expect(tile(page, "Harbour of Glass")).toBeVisible();
  await expect(tile(page, title)).toHaveCount(0);
  await tabs.getByRole("link", { name: /^All \(/ }).click();
  await expect(page).toHaveURL("/library");
  await expect(tabs.getByRole("link", { name: /^All \(/ })).toHaveAttribute("aria-current", "page");

  // An unknown type is All.
  await page.goto("/library?type=nope");
  await expect(tabs.getByRole("link", { name: /^All \(/ })).toHaveAttribute("aria-current", "page");
  await expect(tile(page, title)).toBeVisible();
  await expect(tile(page, "Kestrel Morning")).toBeVisible();

  // A type with nothing in it: an empty state with a way to search, never an error.
  await page.goto("/library?type=book");
  await expect(tabs.getByRole("link", { name: "Books (0)" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Search", exact: true })).toHaveAttribute("href", "/search");
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});

test("the grid lists In progress first with its label", async ({ page, account }) => {
  // Alphabetically last, so only the In progress rule can put it first.
  const title = `Zephyr Beacon ${randomInt(1000, 9999)}`;
  const admin = adminClient();
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "tmdb", media_type: "movie", provider_id: String(randomInt(10_000_000, 99_999_999)), title })
    .select("id")
    .single();
  if (error) throw error;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: await userId(account.username), item_id: item.id, item_media_type: "movie", status: "in_progress" });
  if (entryError) throw entryError;

  await page.goto("/library");
  const first = page.getByRole("list", { name: "Library" }).getByRole("listitem").first();
  await expect(first).toContainText("In progress");
  await expect(first.getByRole("link")).toHaveAccessibleName(`${title}, In progress`);
  await expect(first.getByRole("link")).toHaveAttribute("href", `/library/item/${item.id}`);
});

test("a show is one tile however many seasons", async ({ page }) => {
  // Harbour of Glass has seasons 1 and 2 in the library by now (season 3 was added and removed).
  await page.goto("/library");
  await expect(grid(page).getByRole("link", { name: /^Harbour of Glass, / })).toHaveCount(1);
  await expect(tile(page, "Harbour of Glass")).toHaveAccessibleName(/^Harbour of Glass, 2 seasons, /);
  // And one panel lists every season.
  const dialog = await openTile(page, "Harbour of Glass");
  await expect(dialog.getByRole("heading", { level: 2, name: /^Season \d$/ })).toHaveText(["Season 1", "Season 2"]);
});

test("Other tab only when there are Other entries", async ({ page, account }) => {
  const tabs = page.getByRole("navigation", { name: "Type" });
  await page.goto("/library");
  await expect(tabs.getByRole("link", { name: /^All \(/ })).toBeVisible();
  await expect(tabs.getByRole("link", { name: /^Other/ })).toHaveCount(0);

  const title = `Invented Scrapbook ${randomInt(1000, 9999)}`;
  const admin = adminClient();
  const owner = await userId(account.username);
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "manual", media_type: "other", provider_id: randomUUID(), title, owner_id: owner })
    .select("id")
    .single();
  if (error) throw error;
  const { error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: owner, item_id: item.id, item_media_type: "other" });
  if (entryError) throw entryError;

  await page.goto("/library");
  await expect(tabs.getByRole("link", { name: "Other (1)" })).toBeVisible();
  await tabs.getByRole("link", { name: "Other (1)" }).click();
  await expect(page).toHaveURL("/library?type=other");
  await expect(tile(page, title)).toBeVisible();
});
