import { randomBytes } from "node:crypto";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { adminClient } from "./local-supabase";
import { closeDialog, entry, openTile, tile } from "./library-helpers";
import { newEmail, signInByLink, usernameInHeader } from "./sign-in-helpers";

const APP = "http://localhost:3100";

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
test.describe.configure({ mode: "default" });

async function addOwn(page: Page, title: string, length?: string, type?: string) {
  await page.goto("/search");
  await page.locator("summary", { hasText: "Add your own" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  if (length !== undefined) await page.getByLabel("Length (optional)").fill(length);
  if (type !== undefined) await page.getByRole("combobox", { name: "Type", exact: true }).selectOption({ label: type });
  await page.getByRole("button", { name: "Add your own" }).click();
  await expect(page).toHaveURL(/added=1/);
}

async function itemsTitled(title: string) {
  const { data, error } = await adminClient().from("items").select("id").eq("title", title);
  if (error) throw error;
  return data;
}

test("add your own from search: it queues in Other with its length", async ({ page }) => {
  await addOwn(page, "Invented Channel Let's Play", "24 episodes");

  await page.goto("/library");
  await expect(tile(page, "Invented Channel Let's Play")).toHaveAccessibleName("Invented Channel Let's Play Up next");
  const dialog = await openTile(page, "Invented Channel Let's Play");
  await expect(dialog.locator("header").getByText("Other", { exact: true })).toBeVisible();
  await expect(dialog).toContainText("24 episodes");
});

test("add your own TV from search: its tile is under the TV tab", async ({ page }) => {
  // Unique, because the database keeps the rows of earlier runs.
  const title = `Invented Own Serial ${randomBytes(4).toString("hex")}`;
  await addOwn(page, title, "10 episodes", "TV");

  await page.goto("/library?type=show");
  await expect(tile(page, title)).toBeVisible();
  const dialog = await openTile(page, title);
  await expect(dialog.locator("header").getByText("TV", { exact: true })).toBeVisible();
  await closeDialog(page);
  await page.goto("/library?type=other");
  await expect(tile(page, title)).toHaveCount(0);
});

test("a title with markup renders as text, and no length reads just Other", async ({ page }) => {
  await addOwn(page, "<b>x</b>");
  await page.goto("/library");
  await expect(tile(page, "<b>x</b>")).toBeVisible();
  await expect(page.locator("main b")).toHaveCount(0);
  const dialog = await openTile(page, "<b>x</b>");
  await expect(dialog.locator("header").getByText("Other", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Length", { exact: true })).toHaveCount(0);
  await expect(dialog.locator("b")).toHaveCount(0);
});

test("a 201-character title shows the message and keeps the search", async ({ page }) => {
  const long = "a".repeat(201);
  await page.goto("/search?q=anything&exclude=game");
  await page.locator("summary", { hasText: "Add your own" }).click();
  // The input has no maxlength, so the server's refusal is what's tested.
  await page.getByLabel("Title", { exact: true }).fill(long);
  await page.getByRole("button", { name: "Add your own" }).click();
  await expect(page).toHaveURL(/error=own-entry/);
  await expect(page).toHaveURL(/q=anything/);
  await expect(page).toHaveURL(/exclude=game/);
  await expect(page.getByText("Give it a title of up to 200 characters.")).toBeVisible();
  expect(await itemsTitled(long)).toEqual([]);
});

test("Remove deletes an Other entry and its item", async ({ page }) => {
  // Unique, because the database keeps the rows of earlier runs.
  const title = `Invented Removable Thing ${randomBytes(4).toString("hex")}`;
  await addOwn(page, title, "3 hours");
  expect(await itemsTitled(title)).toHaveLength(1);
  await page.goto("/library");
  const dialog = await openTile(page, title);
  await dialog.getByRole("link", { name: "Remove", exact: true }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page).toHaveURL("/library?type=other");
  await expect(tile(page, title)).toHaveCount(0);
  expect(await itemsTitled(title)).toEqual([]);
});

test("a finished Other entry offers Done again", async ({ page }) => {
  await addOwn(page, "Invented Finished Thing");
  await page.goto("/library");
  const dialog = await openTile(page, "Invented Finished Thing");
  const mine = entry(dialog, "Your entry");
  await mine.getByRole("button", { name: "Finish", exact: true }).click();
  await mine.getByRole("button", { name: "Done again" }).click();
  await expect(dialog.getByText("Done 2 times")).toBeVisible();
  await closeDialog(page);
  await expect(tile(page, "Invented Finished Thing")).toHaveAccessibleName("Invented Finished Thing Finished");
});
