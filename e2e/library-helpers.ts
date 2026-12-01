import { expect, type Locator, type Page } from "@playwright/test";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The My library grid. */
export const grid = (page: Page) => page.getByRole("list", { name: "Library", exact: true });

/** A tile's link: its name is the title, then the caption and status, space-separated, as its text reads ("Title 3 seasons In progress"). */
export const tile = (page: Page, title: string) => grid(page).getByRole("link", { name: new RegExp(`^${escape(title)}(?: |$)`) });

/** Waits until React has attached to an element, so a click on a link is the client's (the dialog), not a page load. */
export async function hydrated(element: Locator) {
  await expect
    .poll(() => element.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))), { timeout: 15_000 })
    .toBe(true);
}

/** Opens a tile on /library as the entry dialog and returns the dialog. */
export async function openTile(page: Page, title: string): Promise<Locator> {
  await hydrated(tile(page, title));
  await tile(page, title).click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Closes the entry dialog with Esc and waits until it is gone. */
export async function closeDialog(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** An entry section in a panel: "Your entry", or a season or version by its label. */
export const entry = (scope: Locator | Page, name: string) => scope.getByRole("region", { name, exact: true });
