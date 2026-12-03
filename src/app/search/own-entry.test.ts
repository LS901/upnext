// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { YouTubeError } from "@/lib/providers/youtube";
import { addVideo, logSyncFailure } from "@/lib/youtube/sync";
import { addOwnEntry } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/catalogue/import", () => ({ importItem: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/youtube/sync", () => ({ addVideo: vi.fn(), logSyncFailure: vi.fn() }));

const USER = { id: "user-1", username: "user-abcd1234" };
const itemInsert = vi.fn();
const entryInsert = vi.fn();
const itemDelete = vi.fn();

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(key, v);
  return data;
}
const own = (extra: Record<string, string | string[]> = {}) =>
  form({ title: "Invented Channel Let's Play", lengthNote: "24 episodes", q: "Kestrel", ...extra });

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(USER);
  vi.mocked(redirect).mockClear();
  vi.mocked(addVideo).mockReset().mockResolvedValue("added");
  vi.mocked(logSyncFailure).mockReset();
  itemInsert.mockReset().mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "item-1" }, error: null }) }) });
  entryInsert.mockReset().mockResolvedValue({ error: null });
  itemDelete.mockReset().mockReturnValue({ eq: () => ({ eq: async () => ({ error: null }) }) });
  vi.mocked(createClient).mockResolvedValue({
    from: vi.fn((table: string) =>
      table === "items" ? { insert: itemInsert, delete: itemDelete } : { insert: entryInsert },
    ),
  } as never);
});

test("adds a manual item and a Backlog entry as the user, then goes back to the search", async () => {
  await expect(addOwnEntry(own({ exclude: ["game"] }))).rejects.toThrow("redirect:/search?q=Kestrel&exclude=game&added=1");
  expect(itemInsert).toHaveBeenCalledExactlyOnceWith({
    provider: "manual",
    media_type: "other",
    provider_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    title: "Invented Channel Let's Play",
    length_note: "24 episodes",
    owner_id: USER.id,
  });
  expect(entryInsert).toHaveBeenCalledExactlyOnceWith({
    item_id: "item-1",
    item_media_type: "other",
    user_id: USER.id,
    status: "backlog",
  });
});

test("adds an own TV entry with its type", async () => {
  await expect(addOwnEntry(own({ mediaType: "show" }))).rejects.toThrow("added=1");
  expect(itemInsert).toHaveBeenCalledWith(expect.objectContaining({ media_type: "show" }));
  expect(entryInsert).toHaveBeenCalledExactlyOnceWith({
    item_id: "item-1",
    item_media_type: "show",
    user_id: USER.id,
    status: "backlog",
  });
  expect(entryInsert.mock.calls[0][0]).not.toHaveProperty("book_version");
});

test("adds an own Book as print", async () => {
  await expect(addOwnEntry(own({ mediaType: "book" }))).rejects.toThrow("added=1");
  expect(itemInsert).toHaveBeenCalledWith(expect.objectContaining({ media_type: "book" }));
  expect(entryInsert).toHaveBeenCalledExactlyOnceWith({
    item_id: "item-1",
    item_media_type: "book",
    book_version: "print",
    user_id: USER.id,
    status: "backlog",
  });
});

test("an unknown type is refused", async () => {
  await expect(addOwnEntry(own({ mediaType: "season" }))).rejects.toThrow("error=own-entry");
  expect(itemInsert).not.toHaveBeenCalled();
  expect(entryInsert).not.toHaveBeenCalled();
});

test("trims the title, and an empty length means none", async () => {
  await expect(addOwnEntry(own({ title: "  Spaced Out  ", lengthNote: "   " }))).rejects.toThrow("added=1");
  expect(itemInsert).toHaveBeenCalledWith(expect.objectContaining({ title: "Spaced Out", length_note: null }));
});

test("accepts exactly 200 characters of title and 100 of length", async () => {
  await expect(addOwnEntry(own({ title: "a".repeat(200), lengthNote: "b".repeat(100) }))).rejects.toThrow("added=1");
});

test.each([
  ["no title", { title: "" }],
  ["a blank title", { title: "   " }],
  ["a 201-character title", { title: "a".repeat(201) }],
  
])("%s goes back with the error and the search kept, and writes nothing", async (_name, extra) => {
  await expect(addOwnEntry(own({ ...extra, exclude: ["book"] }))).rejects.toThrow(
    "redirect:/search?q=Kestrel&exclude=book&error=own-entry",
  );
  expect(itemInsert).not.toHaveBeenCalled();
  expect(entryInsert).not.toHaveBeenCalled();
});

test("a title that isn't text is refused, never cast", async () => {
  const data = own();
  data.delete("title");
  data.append("title", new Blob(["Invented"]), "t.txt");
  await expect(addOwnEntry(data)).rejects.toThrow("error=own-entry");
});

test("if the entry can't be added, the new item is removed again and the error is thrown", async () => {
  entryInsert.mockResolvedValue({ error: { code: "42501", message: "pg 42501" } });
  await expect(addOwnEntry(own())).rejects.toThrow("Couldn't add to the library: pg 42501");
  expect(itemDelete).toHaveBeenCalledOnce();
  expect(redirect).not.toHaveBeenCalled();
});

test("signed-out callers are sent to sign in and nothing is written", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(addOwnEntry(own())).rejects.toThrow("redirect:/login");
  expect(itemInsert).not.toHaveBeenCalled();
});

test("a length note over the limit goes back with its own error, and writes nothing", async () => {
  await expect(addOwnEntry(own({ lengthNote: "b".repeat(101), exclude: ["book"] }))).rejects.toThrow(
    "redirect:/search?q=Kestrel&exclude=book&error=own-length",
  );
  expect(itemInsert).not.toHaveBeenCalled();
});

describe("a YouTube link as the title", () => {
  const LINK = "https://youtu.be/Ab3_de-Fg9h?si=share";

  test("adds the video as an own TV entry through addVideo, as the user, whatever type was picked", async () => {
    const client = await vi.mocked(createClient)();
    await expect(addOwnEntry(own({ title: LINK, mediaType: "game", exclude: ["book"] }))).rejects.toThrow(
      "redirect:/search?q=Kestrel&exclude=book&added=1",
    );
    expect(addVideo).toHaveBeenCalledExactlyOnceWith(client, USER.id, "Ab3_de-Fg9h");
    expect(itemInsert).not.toHaveBeenCalled();
    expect(entryInsert).not.toHaveBeenCalled();
  });

  test("a video already in the library is a quiet success", async () => {
    vi.mocked(addVideo).mockResolvedValue("already");
    await expect(addOwnEntry(own({ title: LINK }))).rejects.toThrow("added=1");
  });

  test("a video YouTube doesn't have goes back with its own error", async () => {
    vi.mocked(addVideo).mockResolvedValue("missing");
    await expect(addOwnEntry(own({ title: LINK }))).rejects.toThrow("redirect:/search?q=Kestrel&error=youtube-missing");
  });

  test("YouTube down goes back with its own error, logged with the status only", async () => {
    const err = new YouTubeError(503);
    vi.mocked(addVideo).mockRejectedValue(err);
    await expect(addOwnEntry(own({ title: LINK }))).rejects.toThrow("redirect:/search?q=Kestrel&error=youtube-down");
    expect(logSyncFailure).toHaveBeenCalledExactlyOnceWith(err);
  });

  test("any other failure is thrown", async () => {
    vi.mocked(addVideo).mockRejectedValue(Object.assign(new Error("pg 42501"), { code: "42501" }));
    await expect(addOwnEntry(own({ title: LINK }))).rejects.toThrow("pg 42501");
  });

  test("a link that isn't to a YouTube video is just a title", async () => {
    await expect(addOwnEntry(own({ title: "https://example.com/watch?v=Ab3_de-Fg9h" }))).rejects.toThrow("added=1");
    expect(addVideo).not.toHaveBeenCalled();
    expect(itemInsert).toHaveBeenCalledWith(expect.objectContaining({ title: "https://example.com/watch?v=Ab3_de-Fg9h" }));
  });
});
