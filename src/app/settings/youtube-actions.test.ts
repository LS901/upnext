// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth/current-user";
import { YouTubeError } from "@/lib/providers/youtube";
import { createClient } from "@/lib/supabase/server";
import { logSyncFailure, syncPlaylist } from "@/lib/youtube/sync";
import { setYoutubePlaylist, syncYoutubeNow } from "./youtube-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/youtube/sync", () => ({ syncPlaylist: vi.fn(), logSyncFailure: vi.fn() }));

const USER = { id: "user-1", username: "user-abcd1234" };
const upsert = vi.fn();
const deleteEq = vi.fn();
const del = vi.fn();
const saved = vi.fn();
const from = vi.fn();
let client: object;

const form = (playlist: string) => {
  const data = new FormData();
  data.append("playlist", playlist);
  return data;
};

beforeEach(() => {
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(USER);
  vi.mocked(syncPlaylist).mockReset().mockResolvedValue(3);
  vi.mocked(logSyncFailure).mockReset();
  upsert.mockReset().mockResolvedValue({ error: null });
  deleteEq.mockReset().mockResolvedValue({ error: null });
  del.mockReset().mockReturnValue({ eq: deleteEq });
  saved.mockReset().mockResolvedValue({ data: null, error: null });
  from.mockReset().mockReturnValue({ upsert, delete: del, select: () => ({ eq: () => ({ maybeSingle: saved }) }) });
  client = { from };
  vi.mocked(createClient).mockResolvedValue(client as never);
});

test("saving a playlist link stores its id as the user's, then syncs it at once", async () => {
  await expect(setYoutubePlaylist(form(" https://www.youtube.com/playlist?list=PLinvented123&si=x "))).rejects.toThrow(
    "redirect:/settings?youtube=synced&added=3",
  );
  expect(from).toHaveBeenCalledWith("youtube_playlists");
  expect(upsert).toHaveBeenCalledExactlyOnceWith({ user_id: USER.id, playlist_id: "PLinvented123", synced_at: null });
  expect(syncPlaylist).toHaveBeenCalledExactlyOnceWith(client, USER.id, { force: true });
});

test.each([
  ["https://www.youtube.com/playlist?list=WL", "watch-later"],
  ["not a link", "invalid"],
])("%s is refused with its own message, and nothing is saved", async (link, reason) => {
  await expect(setYoutubePlaylist(form(link))).rejects.toThrow(`redirect:/settings?youtube=${reason}`);
  expect(upsert).not.toHaveBeenCalled();
  expect(syncPlaylist).not.toHaveBeenCalled();
});

test("an empty link stops syncing: the user's playlist row goes, the videos stay", async () => {
  await expect(setYoutubePlaylist(form("  "))).rejects.toThrow("redirect:/settings?youtube=removed");
  expect(from).toHaveBeenCalledWith("youtube_playlists");
  expect(deleteEq).toHaveBeenCalledExactlyOnceWith("user_id", USER.id);
  expect(from).not.toHaveBeenCalledWith("library_entries");
  expect(syncPlaylist).not.toHaveBeenCalled();
});

test("a playlist YouTube can't find (private or deleted) isn't kept", async () => {
  vi.mocked(syncPlaylist).mockRejectedValue(new YouTubeError(404));
  await expect(setYoutubePlaylist(form("PLinvented123"))).rejects.toThrow("redirect:/settings?youtube=not-found");
  expect(deleteEq).toHaveBeenCalledExactlyOnceWith("user_id", USER.id);
});

test("a playlist YouTube won't share (403 on save) is reported as not found, and not kept", async () => {
  vi.mocked(syncPlaylist).mockRejectedValue(new YouTubeError(403));
  await expect(setYoutubePlaylist(form("PLinvented123"))).rejects.toThrow("redirect:/settings?youtube=not-found");
  expect(deleteEq).toHaveBeenCalledExactlyOnceWith("user_id", USER.id);
});

test("a mistyped replacement puts the previous playlist back", async () => {
  saved.mockResolvedValue({ data: { playlist_id: "PLworking999" }, error: null });
  vi.mocked(syncPlaylist).mockRejectedValue(new YouTubeError(404));
  await expect(setYoutubePlaylist(form("PLtypo"))).rejects.toThrow("redirect:/settings?youtube=not-found");
  expect(upsert).toHaveBeenLastCalledWith({ user_id: USER.id, playlist_id: "PLworking999" });
  expect(deleteEq).not.toHaveBeenCalled();
});

test("Sync now syncs the saved playlist and says how many videos it added", async () => {
  vi.mocked(syncPlaylist).mockResolvedValue(0);
  await expect(syncYoutubeNow()).rejects.toThrow("redirect:/settings?youtube=synced&added=0");
  expect(syncPlaylist).toHaveBeenCalledExactlyOnceWith(client, USER.id, { force: true });
});

test("Sync now with YouTube down says so, logs the status only, and keeps the playlist", async () => {
  const err = new YouTubeError(503);
  vi.mocked(syncPlaylist).mockRejectedValue(err);
  await expect(syncYoutubeNow()).rejects.toThrow("redirect:/settings?youtube=down");
  expect(logSyncFailure).toHaveBeenCalledExactlyOnceWith(err);
  expect(deleteEq).not.toHaveBeenCalled();
});

test("Sync now with no playlist saved goes back to Settings", async () => {
  vi.mocked(syncPlaylist).mockResolvedValue(null);
  await expect(syncYoutubeNow()).rejects.toThrow("redirect:/settings");
});

test("any other failure is thrown", async () => {
  vi.mocked(syncPlaylist).mockRejectedValue(Object.assign(new Error("pg 42501"), { code: "42501" }));
  await expect(syncYoutubeNow()).rejects.toThrow("pg 42501");
});

test("signed-out callers are sent to sign in and nothing is written", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(setYoutubePlaylist(form("PLinvented123"))).rejects.toThrow("redirect:/login");
  await expect(syncYoutubeNow()).rejects.toThrow("redirect:/login");
  expect(upsert).not.toHaveBeenCalled();
  expect(syncPlaylist).not.toHaveBeenCalled();
});
