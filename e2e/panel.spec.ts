import { randomInt, randomUUID } from "node:crypto";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { adminClient } from "./local-supabase";
import { hydrated, tile as libraryTile } from "./library-helpers";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

// The entry panel at /library/item/{id}. Rows are made directly in the database
// for a fresh user, so no provider is called; every title is invented and unique
// to this file.

const APP = "http://localhost:3100";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>>; userId: string };

// Signed in once per worker (local Auth rate-limits sign-in emails). Each test
// seeds its own titles.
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
test.describe.configure({ mode: "default" });

// Poster URLs point at the real image CDNs; never let the browser fetch them.
test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\/(image\.tmdb\.org|images\.igdb\.com)\//, (route) => route.abort());
});

const providerId = () => String(randomInt(10_000_000, 99_999_999));
const unique = (title: string) => `${title} ${randomInt(1000, 9999)}`;

/** A catalogue movie, tracked by the user (queued unless `status` says otherwise). */
async function seedMovie(userId: string, title: string, status: "backlog" | "in_progress" | "finished" = "backlog") {
  const admin = adminClient();
  const { data: item, error } = await admin
    .from("items")
    .insert({
      provider: "tmdb",
      media_type: "movie",
      provider_id: providerId(),
      title,
      runtime_minutes: 104,
      genres: ["Drama", "Mystery"],
      score: 71,
      score_count: 321,
    })
    .select("id")
    .single();
  if (error) throw error;
  const { data: entry, error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: userId, item_id: item.id, item_media_type: "movie", status })
    .select("id")
    .single();
  if (entryError) throw entryError;
  return { itemId: item.id, entryId: entry.id };
}

async function seedOwn(userId: string, title: string) {
  const admin = adminClient();
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "manual", media_type: "other", provider_id: randomUUID(), title, owner_id: userId })
    .select("id")
    .single();
  if (error) throw error;
  const { data: entry, error: entryError } = await admin
    .from("library_entries")
    .insert({ user_id: userId, item_id: item.id, item_media_type: "other" })
    .select("id")
    .single();
  if (entryError) throw entryError;
  return { itemId: item.id, entryId: entry.id };
}

/**
 * A native form post answers without hydration, but this app's page does not paint
 * from that answer (the same on /library), so look at the page again with a GET.
 */
async function reloaded(page: Page) {
  await expect.poll(() => page.url()).toContain("/library/item/");
  await page.goto(page.url());
}

const block = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

// With scripting off outright, React's streamed Suspense content stays in a hidden
// element (its swap is an inline script), so the app shows nothing; the real
// no-JavaScript experience is the plain forms, which these tests reach by blocking
// every Next script chunk: the page streams in as usual but never hydrates.
test.describe("without hydration", () => {
  test.beforeEach(async ({ context }) => {
    await context.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  });

  test("the panel shows stats and changes status without JavaScript", async ({ page, account }) => {
    const title = unique("Marrow Lantern");
    const { itemId } = await seedMovie(account.userId, title);
    await page.goto(`/library/item/${itemId}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("1 h 44 min")).toBeVisible();
    await expect(page.getByText("Drama", { exact: true })).toBeVisible();
    await expect(page.getByText(/overview|synopsis/i)).toHaveCount(0);
    await expect(page.getByText("Started today")).toHaveCount(0);

    await page.getByRole("button", { name: "Start", exact: true }).click();
    await reloaded(page);
    await expect(page.getByText("Started today")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Back to Up next" })).toBeVisible();
  });

  test("remove asks first, then removes", async ({ page, account }) => {
    const title = unique("Cinder Mirror");
    const { itemId } = await seedMovie(account.userId, title);
    const panel = `/library/item/${itemId}`;
    await page.goto(panel);
    await page.getByRole("link", { name: "Remove", exact: true }).click();
    await expect(page.getByText(`Remove ${title} from your library? Its note, play count and list places go too.`)).toBeVisible();

    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(panel);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

    await page.getByRole("link", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page).toHaveURL("/library?type=movie");
    await expect(page.getByText(title)).toHaveCount(0);
  });

  test("retag an own entry to TV", async ({ page, account }) => {
    const title = unique("Quiet Almanac");
    const { itemId } = await seedOwn(account.userId, title);
    await page.goto(`/library/item/${itemId}`);
    await expect(page.locator("header").getByText("Other", { exact: true })).toBeVisible();
    await page.getByLabel("Type").selectOption("TV");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await reloaded(page);
    await expect(page.locator("header").getByText("TV", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

// With JavaScript, a link from My library opens the panel in a dialog over the
// page (an intercepting route); the URL is still the panel's own.
test.describe("as a dialog", () => {
  /** My library, once its tile is hydrated, so a link click is intercepted. */
  async function openLibrary(page: Page, title: string) {
    await page.goto("/library");
    await hydrated(libraryTile(page, title));
  }
  const tile = libraryTile;

  test("a tile opens the panel as a dialog, Esc closes it and focus returns", async ({ page, account }) => {
    const title = unique("Lumen Weir");
    const { itemId } = await seedMovie(account.userId, title);
    await openLibrary(page, title);
    await tile(page, title).click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(`/library/item/${itemId}`);
    await expect(dialog.getByRole("heading", { level: 2, name: title })).toBeVisible();
    // INV-007: the credits stay reachable with the dialog open.
    await expect(dialog.getByRole("link", { name: "Credits" })).toHaveAttribute("href", "/credits");
    // Opening and cancelling the remove step stays in the dialog and adds no history, so Esc still closes it.
    await dialog.getByRole("link", { name: "Remove", exact: true }).click();
    await dialog.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(`/library/item/${itemId}`);
    await expect(dialog.getByRole("link", { name: "Remove", exact: true })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL("/library");
    await expect(tile(page, title)).toBeFocused();
  });

  test("focus returns to the tile when its click didn't focus it (as in Safari)", async ({ page, account }) => {
    const title = unique("Sedge Compass");
    await seedMovie(account.userId, title);
    await openLibrary(page, title);
    // A dispatched click runs the link without focusing it, like a mouse click in Safari or Firefox.
    await tile(page, title).dispatchEvent("click");
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(tile(page, title)).toBeFocused();
  });

  test("on a phone the close button stays in view while the dialog scrolls", async ({ page, account }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    const title = unique("Wren Causeway");
    await seedMovie(account.userId, title);
    await openLibrary(page, title);
    await tile(page, title).click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog.getByRole("heading", { level: 2, name: title })).toBeVisible();
    await dialog.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(dialog.getByRole("link", { name: "Credits" })).toBeInViewport();
    await expect(dialog.getByRole("heading", { level: 2, name: title })).not.toBeInViewport();
    const close = dialog.getByRole("button", { name: "Close" });
    await expect(close).toBeInViewport();
    expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test("a tile for an entry removed meanwhile shows not found, not a panel", async ({ page, account }) => {
    const title = unique("Dunlin Quarry");
    const { entryId } = await seedMovie(account.userId, title);
    await openLibrary(page, title);
    const { error } = await adminClient().from("library_entries").delete().eq("id", entryId);
    if (error) throw error;
    await tile(page, title).click();
    await expect(page.getByText("This page could not be found")).toBeVisible();
    await expect(page.getByRole("dialog").getByText(title)).toHaveCount(0);
    // notFound() in the intercepted page reaches the root boundary: the app's usual 404, no empty dialog.
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("reloading the panel URL shows the full page", async ({ page, account }) => {
    const title = unique("Brine Atlas");
    const { itemId } = await seedMovie(account.userId, title);
    await openLibrary(page, title);
    await tile(page, title).click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(`/library/item/${itemId}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("remove from the dialog closes it and the tile is gone", async ({ page, account }) => {
    const title = unique("Gannet Psalm");
    await seedMovie(account.userId, title);
    await openLibrary(page, title);
    await tile(page, title).click();
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.getByRole("link", { name: "Remove", exact: true }).click();
    await expect(dialog.getByText(`Remove ${title} from your library?`, { exact: false })).toBeVisible();
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();

    await expect(page).toHaveURL("/library?type=movie");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "My library" })).toBeVisible();
    await expect(tile(page, title)).toHaveCount(0);
    // In the page, that is: Next keeps the closed dialog in the DOM, hidden, for Back.
    await expect(page.getByRole("main").getByText(title)).toHaveCount(0);
    // Focus lands on the page, not on <body>, now that the button that held it is gone.
    await expect(page.getByRole("heading", { level: 1, name: "My library" })).toBeFocused();
  });

  test("status change inside the dialog updates it in place", async ({ page, account }) => {
    const title = unique("Kestrel Hollow");
    const { itemId } = await seedMovie(account.userId, title);
    await openLibrary(page, title);
    await tile(page, title).click();
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.getByRole("button", { name: "Start", exact: true }).click();

    await expect(dialog.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(dialog.getByText("Started today")).toBeVisible();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(`/library/item/${itemId}`);
  });

  test("the full page's remove step stays a full page", async ({ page, account }) => {
    const title = unique("Plover Ledger");
    const { itemId } = await seedMovie(account.userId, title);
    await page.goto(`/library/item/${itemId}`);
    // Hydrated: React has attached itself to the page's elements.
    await page.waitForFunction(() => Object.keys(document.querySelector("main")!).some((k) => k.startsWith("__react")));
    await page.getByRole("link", { name: "Remove", exact: true }).click();

    await expect(page.getByText(`Remove ${title} from your library?`, { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test("a show's panel lists each season with its own actions", async ({ page, account }) => {
  const admin = adminClient();
  const title = unique("Harbour Lanterns");
  const tmdbId = providerId();
  const { data: show, error } = await admin
    .from("items")
    .insert({ provider: "tmdb", media_type: "show", provider_id: tmdbId, title, genres: ["Drama"] })
    .select("id")
    .single();
  if (error) throw error;
  const { data: seasons, error: seasonError } = await admin
    .from("seasons")
    .insert([
      { show_id: show.id, season_number: 1, episode_count: 8 },
      { show_id: show.id, season_number: 2, episode_count: 8, air_date: "2021-03-04", runtime_minutes: 400 },
      { show_id: show.id, season_number: 3, episode_count: 6 },
    ])
    .select("id, season_number");
  if (seasonError) throw seasonError;
  const id = (n: number) => seasons.find((s) => s.season_number === n)!.id;
  const { error: entryError } = await admin.from("library_entries").insert([
    { user_id: account.userId, season_id: id(1), status: "finished" as const },
    { user_id: account.userId, season_id: id(2), status: "in_progress" as const },
    { user_id: account.userId, season_id: id(3), status: "backlog" as const },
  ]);
  if (entryError) throw entryError;

  await page.goto(`/library/item/${show.id}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^Season \d$/ })).toHaveText(["Season 1", "Season 2", "Season 3"]);
  await expect(page.getByText("1 of 3 seasons finished")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeVisible();
  // Each season's details, as its My library row read; the show's length is its In progress season's runtime.
  await expect(block(page, "Season 2")).toContainText("8 episodes · 2021 · Time to finish: 6 h 40 min");
  await expect(block(page, "Season 3")).toContainText("6 episodes · Time to finish: unknown");
  await expect(page.getByRole("definition").filter({ hasText: "Time to finish: 6 h 40 min" })).toBeVisible();
  await expect(block(page, "Season 1").getByRole("button", { name: "Watched again" })).toBeVisible();
  await expect(block(page, "Season 2").getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(block(page, "Season 3").getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add seasons" })).toHaveAttribute("href", `/search/show/${tmdbId}`);

  // Finishing season 2 from its own block moves only that season.
  await block(page, "Season 2").getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByText("2 of 3 seasons finished")).toBeVisible();
  await expect(block(page, "Season 2").getByRole("button", { name: "Watched again" })).toBeVisible();
});

test("note and list work from the panel", async ({ page, account }) => {
  const admin = adminClient();
  const title = unique("Tern Orchard");
  const { itemId } = await seedMovie(account.userId, title);
  const { error } = await admin.from("lists").insert({ user_id: account.userId, name: "Invented Shelf" });
  if (error) throw error;

  await page.goto(`/library/item/${itemId}`);
  await page.getByText("Note", { exact: true }).click();
  await page.getByLabel(`Note for ${title}`).fill("Watch with the good speakers.");
  await page.getByRole("button", { name: "Save note" }).click();
  // Wait for the save to land before reloading.
  await expect
    .poll(async () => (await admin.from("entry_notes").select("body").eq("user_id", account.userId)).data?.map((r) => r.body))
    .toEqual(["Watch with the good speakers."]);
  await page.reload();
  await page.getByText("Note", { exact: true }).click();
  await expect(page.getByLabel(`Note for ${title}`)).toHaveValue("Watch with the good speakers.");

  await page.getByLabel(`Add ${title} to a list`).selectOption("Invented Shelf");
  await page.getByRole("button", { name: "Add to list" }).click();
  await expect(page.getByText("On Invented Shelf")).toBeVisible();
});

test("panel 404s for an untracked or foreign item", async ({ page }) => {
  const admin = adminClient();
  const untracked = unique("Unlisted Beacon");
  const { data: item, error } = await admin
    .from("items")
    .insert({ provider: "tmdb", media_type: "movie", provider_id: providerId(), title: untracked })
    .select("id")
    .single();
  if (error) throw error;

  const { data: other, error: userError } = await admin.auth.admin.createUser({
    email: `panel-${randomUUID()}@example.test`,
    email_confirm: true,
  });
  if (userError) throw userError;
  const foreign = unique("Stranger Ledger");
  const { itemId: foreignId } = await seedOwn(other.user.id, foreign);

  for (const [path, hidden] of [
    [`/library/item/${item.id}`, untracked],
    [`/library/item/${foreignId}`, foreign],
    ["/library/item/not-a-uuid", "not-a-uuid"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText("This page could not be found")).toBeVisible();
    await expect(page.getByText(hidden, { exact: false })).toHaveCount(0);
    // Nor anywhere in the raw response (HTML or RSC payload). The malformed id is the
    // URL itself, which the response may echo, so only real titles are checked.
    if (hidden !== "not-a-uuid") expect(await (await page.request.get(path)).text()).not.toContain(hidden);
  }
  await admin.auth.admin.deleteUser(other.user.id);
});
