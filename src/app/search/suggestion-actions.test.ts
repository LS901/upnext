// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { setSuggestionHidden } from "./suggestion-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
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


beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(USER);
  vi.mocked(refresh).mockClear();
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

test("Not interested records the suggestion as the user, by provider, type and id only, then refreshes the rows", async () => {
  await setSuggestionHidden(film("1"));
  expect(from).toHaveBeenCalledWith("dismissed_suggestions");
  expect(insert).toHaveBeenCalledExactlyOnceWith({ user_id: USER.id, provider: "tmdb", media_type: "movie", provider_id: "9001" });
  // The row re-renders without it, and the next title in the pool fills the end.
  expect(refresh).toHaveBeenCalledOnce();
});

test("dismissing twice (23505) is a quiet success", async () => {
  insert.mockResolvedValue({ error: { code: "23505", message: "duplicate" } });
  await setSuggestionHidden(film("1"));
  expect(refresh).toHaveBeenCalledOnce();
});

test("any other insert error throws, so the card never looks hidden when it isn't", async () => {
  insert.mockResolvedValue({ error: { code: "XX000", message: "down" } });
  await expect(setSuggestionHidden(film("1"))).rejects.toThrow();
  expect(refresh).not.toHaveBeenCalled();
});

test("Undo deletes only the user's own row for that suggestion, then refreshes so the card comes back", async () => {
  await setSuggestionHidden(film("0"));
  expect(refresh).toHaveBeenCalledOnce();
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
  await setSuggestionHidden(film("1", fields));
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ provider: fields.provider, media_type: fields.mediaType }));
});

test.each([
  ["an own entry", { provider: "manual", mediaType: "other" }],
  ["a mismatched provider and type", { provider: "igdb", mediaType: "movie" }],
  ["a non-numeric id", { providerId: "9001; drop" }],
  ["an empty id", { providerId: "" }],
  ["a hidden value that isn't 0 or 1", { hidden: "yes" }],
])("refuses %s and writes nothing", async (_name, fields) => {
  await expect(setSuggestionHidden(film("1", fields))).rejects.toThrow("Not a suggestion that can be hidden.");
  expect(insert).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
});

test("signed-out callers are sent to sign in and nothing is written", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(setSuggestionHidden(film("1"))).rejects.toThrow("redirect:/login");
  expect(insert).not.toHaveBeenCalled();
});
