import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { tile } from "./library-helpers";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

// YouTube videos as own TV entries: a pasted link on Search, and a playlist synced
// from Settings. The stub (e2e/stub-providers.ts) serves the playlist
// PLe2eInvented (e2eVideo001, e2eVideo002), PLe2eMissing (404) and the videos in
// e2e/fixtures/youtube-videos.json.

const APP = "http://localhost:3100";
const STUB = "http://127.0.0.1:3101";
const VIDEO_1 = "Invented Workshop: Building a Tiny Lighthouse";
const VIDEO_2 = "Invented Speedrun Marathon Highlights";
const VIDEO_3 = "Invented Field Recording at Dawn";

type Account = { state: Awaited<ReturnType<BrowserContext["storageState"]>> };

// One fresh user, signed in once per worker (local Auth rate-limits sign-in emails).
const test = base.extend<object, { account: Account }>({
  account: [
    async ({ browser }, provide) => {
      const context = await browser.newContext({ baseURL: APP });
      const page = await context.newPage();
      const email = newEmail();
      await signInByLink(page, email, email);
      await usernameInHeader(page).textContent();
      const state = await context.storageState();
      await context.close();
      await provide({ state });
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => provide(account.state),
});
// The tests build on one library, in order.
test.describe.configure({ mode: "serial" });

async function pasteOnSearch(page: Page, link: string) {
  await page.goto("/search");
  await page.locator("summary", { hasText: "Add your own" }).click();
  await page.getByLabel("Title", { exact: true }).fill(link);
  await page.getByRole("button", { name: "Add your own" }).click();
}

async function savePlaylist(page: Page, link: string) {
  await page.goto("/settings");
  await page.getByLabel("Playlist link").fill(link);
  await page.getByRole("button", { name: "Save playlist" }).click();
}

const notice = (page: Page) => page.getByRole("region", { name: "YouTube" }).getByRole("status");
const problem = (page: Page) => page.getByRole("region", { name: "YouTube" }).getByRole("alert");

test("a pasted YouTube link adds the video as TV, with its title, length, channel, thumbnail and a link back", async ({ page }) => {
  await pasteOnSearch(page, "https://youtu.be/e2eVideo003?si=share");
  await expect(page).toHaveURL(/added=1/);

  await page.goto("/library?type=show");
  const video = tile(page, VIDEO_3);
  await expect(video).toBeVisible();
  await expect(video.locator("img")).toHaveAttribute("src", /^https:\/\/i\.ytimg\.com\/vi\/e2eVideo003\/mqdefault\.jpg/);

  // The full panel page, as a reload or a shared link opens it.
  await page.goto((await video.getAttribute("href"))!);
  await expect(page.getByRole("heading", { level: 1, name: VIDEO_3 })).toBeVisible();
  await expect(page.locator("header").getByText("TV", { exact: true })).toBeVisible();
  await expect(page.getByText("12 min · Invented Sounds")).toBeVisible();
  await expect(page.getByRole("link", { name: /Watch on YouTube/ })).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=e2eVideo003",
  );
});

test("pasting the same link again keeps one entry", async ({ page }) => {
  await pasteOnSearch(page, "https://www.youtube.com/watch?v=e2eVideo003");
  await expect(page).toHaveURL(/added=1/);
  await page.goto("/library?type=show");
  await expect(tile(page, VIDEO_3)).toHaveCount(1);
});

test("a link to a video YouTube doesn't have says so", async ({ page }) => {
  await pasteOnSearch(page, "https://youtu.be/e2eMissing1");
  // In the form: Next's route announcer is an (empty) alert too.
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "We couldn't find that video on YouTube. Check the link, and that the video isn't private.",
  );
});

test("Watch Later can't be synced, and Settings says why", async ({ page }) => {
  await savePlaylist(page, "https://www.youtube.com/playlist?list=WL");
  await expect(problem(page)).toContainText("YouTube doesn't let apps read Watch Later");
  await expect(page.getByLabel("Playlist link")).toHaveValue("");
});

test("a playlist YouTube can't find is reported and not kept", async ({ page }) => {
  await savePlaylist(page, "https://www.youtube.com/playlist?list=PLe2eMissing");
  await expect(problem(page)).toHaveText("We couldn't find that playlist. Make sure it's public or unlisted, not private.");
  await expect(page.getByLabel("Playlist link")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Sync now" })).toHaveCount(0);
});

test("saving a playlist adds its videos to TV Up next at once, after what's already queued", async ({ page }) => {
  await savePlaylist(page, "https://www.youtube.com/playlist?list=PLe2eInvented&si=share");
  await expect(notice(page)).toHaveText("Synced. Added 2 videos to TV Up next.");
  await expect(page.getByLabel("Playlist link")).toHaveValue("https://www.youtube.com/playlist?list=PLe2eInvented");

  // Home's TV tab: the pasted video first, then the playlist in its order.
  await page.goto("/?type=show");
  const queue = page.getByRole("list", { name: "TV up next", exact: true });
  await expect(queue.getByText(VIDEO_2)).toBeVisible();
  const order = await queue.getByRole("listitem").allTextContents();
  const at = (title: string) => order.findIndex((t) => t.includes(title));
  expect(at(VIDEO_3)).toBeLessThan(at(VIDEO_1));
  expect(at(VIDEO_1)).toBeLessThan(at(VIDEO_2));
});

test("a removed video isn't added back by Sync now", async ({ page }) => {
  await page.goto("/library?type=show");
  await page.goto((await tile(page, VIDEO_1).getAttribute("href"))!);
  await page.getByRole("link", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page).toHaveURL(/\/library/);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(notice(page)).toHaveText("Synced. No new videos.");
  await page.goto("/library?type=show");
  await expect(tile(page, VIDEO_2)).toBeVisible();
  await expect(tile(page, VIDEO_1)).toHaveCount(0);
});

test("Stop syncing forgets the playlist and keeps the videos", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Stop syncing" }).click();
  await expect(notice(page)).toHaveText("Stopped syncing. Videos already added stay in your library.");
  await expect(page.getByLabel("Playlist link")).toHaveValue("");
  await page.goto("/library?type=show");
  await expect(tile(page, VIDEO_2)).toBeVisible();
});

test("YouTube gets the key in a header, never the URL, and only ids", async ({ request }) => {
  const calls = (await (await request.get(`${STUB}/__requests?provider=youtube`)).json()) as {
    params: Record<string, string>;
    keyInHeader: boolean;
  }[];
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect(call.keyInHeader).toBe(true);
    expect(Object.keys(call.params).every((k) => ["part", "maxResults", "playlistId", "pageToken", "id"].includes(k))).toBe(true);
  }
});
