// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { setSuggestionHidden } from "./suggestion-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const USER = { id: "user-1", username: "user-abcd1234" };
const insert = vi.fn();
const del = vi.fn();
const eqs: [string, string][] = [];
const from = vi.fn();

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

const film = (hidden: string, extra: Record<string, string> = {}) =>
  form({ provider: "tmdb", mediaType: "movie", providerId: "9001", hidden, ...extra });

const SHOWN = { hidden: false };

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(USER);
  insert.mockReset().mockResolvedValue({ error: null });
  eqs.length = 0;
  // delete().eq(...).eq(...): each eq records its filter; the last one resolves.
  const chain = {
    eq: vi.fn((col: string, val: string) => {
      eqs.push([col, val]);
      return Object.assign(Promise.resolve({ error: null }), chain);
    }),
  };
  del.mockReset().mockReturnValue(chain);
  from.mockReset().mockReturnValue({ insert, delete: del });
  vi.mocked(createClient).mockResolvedValue({ from } as never);
});

test("Not interested records the suggestion as the user, by provider, type and id only", async () => {
  expect(await setSuggestionHidden(SHOWN, film("1"))).toEqual({ hidden: true });
  expect(from).toHaveBeenCalledWith("dismissed_suggestions");
  expect(insert).toHaveBeenCalledExactlyOnceWith({ user_id: USER.id, provider: "tmdb", media_type: "movie", provider_id: "9001" });
});

test("dismissing twice (23505) is a quiet success", async () => {
  insert.mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
  expect(await setSuggestionHidden(SHOWN, film("1"))).toEqual({ hidden: true });
});

test("any other insert error throws, so the card never looks hidden when it isn't", async () => {
  insert.mockResolvedValue({ error: { code: "XX000", message: "down" } });
  await expect(setSuggestionHidden(SHOWN, film("1"))).rejects.toThrow();
});

test("Undo deletes only the user's own row for that suggestion", async () => {
  expect(await setSuggestionHidden({ hidden: true }, film("0"))).toEqual({ hidden: false });
  expect(insert).not.toHaveBeenCalled();
  expect(del).toHaveBeenCalledOnce();
  expect(eqs).toEqual([
    ["user_id", USER.id],
    ["provider", "tmdb"],
    ["media_type", "movie"],
    ["provider_id", "9001"],
  ]);
});

test.each([
  ["a TV show from TMDB", { provider: "tmdb", mediaType: "show" }],
  ["a game from IGDB", { provider: "igdb", mediaType: "game" }],
  ["a book from Hardcover", { provider: "hardcover", mediaType: "book" }],
])("accepts %s", async (_name, fields) => {
  expect(await setSuggestionHidden(SHOWN, film("1", fields))).toEqual({ hidden: true });
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ provider: fields.provider, media_type: fields.mediaType }));
});

test.each([
  ["an own entry", { provider: "manual", mediaType: "other" }],
  ["a mismatched provider and type", { provider: "igdb", mediaType: "movie" }],
  ["a non-numeric id", { providerId: "9001; drop" }],
  ["an empty id", { providerId: "" }],
  ["a hidden value that isn't 0 or 1", { hidden: "yes" }],
])("refuses %s and writes nothing", async (_name, fields) => {
  await expect(setSuggestionHidden(SHOWN, film("1", fields))).rejects.toThrow("Not a suggestion that can be hidden.");
  expect(insert).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
});

test("signed-out callers are sent to sign in and nothing is written", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(setSuggestionHidden(SHOWN, film("1"))).rejects.toThrow("redirect:/login");
  expect(insert).not.toHaveBeenCalled();
});
