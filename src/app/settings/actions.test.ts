// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { refresh, revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { getWatchCatalogue } from "@/lib/watch/catalogue";
import { saveWatchSettings } from "@/lib/watch/settings";
import { setLibraryPrivate, setUsername, setWatchServices } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/recommendations/library", () => ({ getGenreEntries: vi.fn() }));
vi.mock("@/lib/recommendations/suggest", () => ({ genreOptions: vi.fn() }));
vi.mock("@/lib/watch/catalogue", () => ({ getWatchCatalogue: vi.fn() }));
vi.mock("@/lib/watch/settings", () => ({ saveWatchSettings: vi.fn() }));

const USER = { id: "user-1", username: "user-abcd1234" };
const update = vi.fn();
const eq = vi.fn();
const from = vi.fn();

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(key, v);
  return data;
}

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(USER);
  vi.mocked(refresh).mockClear();
  vi.mocked(revalidatePath).mockClear();
  eq.mockReset().mockResolvedValue({ error: null });
  update.mockReset().mockReturnValue({ eq });
  from.mockReset().mockReturnValue({ update });
  vi.mocked(createClient).mockResolvedValue({ from } as never);
});

test("setLibraryPrivate sets the switch on the user's own profile when the box is ticked", async () => {
  await setLibraryPrivate(form({ private: "on" }));
  expect(from).toHaveBeenCalledWith("profiles");
  expect(update).toHaveBeenCalledExactlyOnceWith({ library_private: true });
  expect(eq).toHaveBeenCalledExactlyOnceWith("id", USER.id);
  expect(refresh).toHaveBeenCalledOnce();
});

test("setLibraryPrivate clears it when the box isn't ticked", async () => {
  await setLibraryPrivate(form({}));
  expect(update).toHaveBeenCalledExactlyOnceWith({ library_private: false });
});

test("setLibraryPrivate throws when the update fails, so the switch never looks saved", async () => {
  eq.mockResolvedValue({ error: { code: "XX000", message: "down" } });
  await expect(setLibraryPrivate(form({ private: "on" }))).rejects.toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
});

test("setUsername saves a lowercased, trimmed username on the user's own profile", async () => {
  await expect(setUsername(form({ username: "  Invented-Reader7 " }))).rejects.toThrow("redirect:/settings");
  expect(update).toHaveBeenCalledExactlyOnceWith({ username: "invented-reader7" });
  expect(eq).toHaveBeenCalledExactlyOnceWith("id", USER.id);
  // The header shows the username on every page.
  expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/", "layout");
});

test.each([
  ["too short", "ab"],
  ["too long", "a".repeat(31)],
  ["an email (INV-009)", "ada@example.test"],
  ["a space", "ada lovelace"],
  ["a leading hyphen", "-ada"],
  ["a slash", "ada/../x"],
])("setUsername refuses %s with a message and writes nothing", async (_name, username) => {
  await expect(setUsername(form({ username }))).rejects.toThrow("redirect:/settings?error=username");
  expect(update).not.toHaveBeenCalled();
});

test("a username someone else has is refused with its own message", async () => {
  eq.mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
  await expect(setUsername(form({ username: "taken-name" }))).rejects.toThrow("redirect:/settings?error=username-taken");
});

test("signed-out callers are sent to sign in and nothing is written", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(setLibraryPrivate(form({ private: "on" }))).rejects.toThrow("redirect:/login");
  await expect(setUsername(form({ username: "fine-name" }))).rejects.toThrow("redirect:/login");
  expect(update).not.toHaveBeenCalled();
});

const offered = (ids: number[]) =>
  ids.map((id) => ({ id, name: `Service ${id}`, logoPath: null, priorities: { GB: id } }));

test("setWatchServices saves a valid region and keeps only ids offered there", async () => {
  vi.mocked(getWatchCatalogue).mockResolvedValue(offered([8, 9]));
  await expect(setWatchServices(form({ region: "GB", service: ["8", "999"] }))).rejects.toThrow("redirect:/settings");
  expect(saveWatchSettings).toHaveBeenCalledExactlyOnceWith(expect.anything(), USER.id, "GB", [8]);
});

test.each([
  ["a region with no data", "FR"],
  ["a bad code", "gbr"],
  ["no region", ""],
])("setWatchServices refuses %s and saves nothing", async (_name, region) => {
  vi.mocked(getWatchCatalogue).mockResolvedValue(offered([8]));
  await expect(setWatchServices(form({ region, service: "8" }))).rejects.toThrow("redirect:/settings?error=watch-region");
  expect(saveWatchSettings).not.toHaveBeenCalled();
});

test("with the catalogue down nothing is saved", async () => {
  vi.mocked(getWatchCatalogue).mockResolvedValue(null);
  await expect(setWatchServices(form({ region: "GB", service: "8" }))).rejects.toThrow("redirect:/settings?error=watch-down");
  expect(saveWatchSettings).not.toHaveBeenCalled();
});

test("more than 100 ids keep the first 100", async () => {
  const ids = Array.from({ length: 150 }, (_, i) => i + 1);
  vi.mocked(getWatchCatalogue).mockResolvedValue(offered(ids));
  await expect(setWatchServices(form({ region: "GB", service: ids.map(String) }))).rejects.toThrow("redirect:/settings");
  expect(vi.mocked(saveWatchSettings).mock.calls[0][3]).toEqual(ids.slice(0, 100));
});

test("setWatchServices ignores repeats and non-numbers", async () => {
  vi.mocked(getWatchCatalogue).mockResolvedValue(offered([8, 9]));
  await expect(setWatchServices(form({ region: "GB", service: ["8", "8", "x", "9.5", "9"] }))).rejects.toThrow("redirect:/settings");
  expect(vi.mocked(saveWatchSettings).mock.calls[0][3]).toEqual([8, 9]);
});
