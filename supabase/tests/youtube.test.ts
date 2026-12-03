// YouTube videos as own TV entries: the playlist setting and the synced-video
// record are the owner's alone (INV-001, INV-002), a sync adds each new video
// once, in playlist order, at the bottom of TV Up next, and never re-adds one the
// user removed or touches an entry when a video leaves the playlist (INV-003).
// YouTube HTTP is stubbed; Supabase requests go to the real local database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { deleteEntry } from "../../src/lib/library/queries";
import { addVideo, syncPlaylist } from "../../src/lib/youtube/sync";
import videos from "../../src/lib/providers/__fixtures__/youtube-videos.json";
import { adminClient, anonClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

vi.mock("server-only", () => ({}));

const YT = "http://youtube.test/youtube/v3";
const realFetch = globalThis.fetch;

const [A, B, C] = ["vidAAAAAAA1", "vidBBBBBBB2", "vidCCCCCCC3"];
let playlist: string[] = [];
let youtubeCalls: URL[] = [];

function youtube(url: URL): Response {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  if (url.pathname.endsWith("/playlistItems")) {
    return json({ items: playlist.map((videoId) => ({ contentDetails: { videoId } })) });
  }
  const wanted = url.searchParams.get("id")!.split(",");
  // "long0000001" and the like: generated videos for the long-playlist test.
  const generated = wanted
    .filter((id) => id.startsWith("long"))
    .map((id) => ({ id, snippet: { title: `Invented Long ${id}`, channelTitle: "Invented" }, contentDetails: { duration: "PT5M" } }));
  return json({ items: [...videos.items.filter((v) => wanted.includes(v.id)), ...generated] });
}

describe("YouTube videos", () => {
  let owner: TestUser;
  let other: TestUser;

  const savePlaylist = async (u: TestUser, playlistId = "PLinvented123") => {
    const { error } = await u.client.from("youtube_playlists").upsert({ user_id: u.id, playlist_id: playlistId, synced_at: null });
    expect(error).toBeNull();
  };
  const tvQueue = async (u: TestUser) => {
    const { data, error } = await u.client
      .from("library_entries")
      .select("id, item_media_type, status, up_next_position, item:items(title, image_ref, length_note, provider)")
      .eq("user_id", u.id)
      .eq("item_media_type", "show")
      .order("up_next_position");
    expect(error).toBeNull();
    return data!;
  };

  beforeAll(async () => {
    owner = await createTestUser("yt-owner");
    other = await createTestUser("yt-other");
  });

  beforeEach(() => {
    playlist = [A, B, C];
    youtubeCalls = [];
    vi.stubEnv("YOUTUBE_API_BASE_URL", YT);
    vi.stubEnv("YOUTUBE_API_KEY", "yt-key-for-tests");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.host !== "youtube.test") return realFetch(input, init);
        youtubeCalls.push(url);
        return youtube(url);
      }),
    );
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    const admin = adminClient();
    for (const u of [owner, other]) {
      await admin.from("library_entries").delete().eq("user_id", u.id);
      await admin.from("items").delete().eq("owner_id", u.id);
      await admin.from("youtube_playlists").delete().eq("user_id", u.id);
      await admin.from("youtube_synced_videos").delete().eq("user_id", u.id);
    }
  });

  afterAll(async () => {
    await deleteTestUsers([owner, other].filter(Boolean));
  });

  test("INV-002: the playlist and the synced videos are readable by their owner only", async () => {
    await savePlaylist(owner);
    await syncPlaylist(owner.client, owner.id, { force: true });

    const own = await owner.client.from("youtube_playlists").select("playlist_id").eq("user_id", owner.id);
    expect(own.data).toEqual([{ playlist_id: "PLinvented123" }]);
    expect((await owner.client.from("youtube_synced_videos").select("video_id").eq("user_id", owner.id)).data).toHaveLength(3);

    for (const client of [other.client, anonClient()]) {
      expect((await client.from("youtube_playlists").select("playlist_id").eq("user_id", owner.id)).data ?? []).toEqual([]);
      expect((await client.from("youtube_synced_videos").select("video_id").eq("user_id", owner.id)).data ?? []).toEqual([]);
    }
  });

  test("INV-001: nobody writes another user's playlist or synced videos", async () => {
    await savePlaylist(owner);
    const forged = await other.client.from("youtube_playlists").insert({ user_id: owner.id, playlist_id: "PLforged" });
    expect(forged.error).not.toBeNull();
    const changed = await other.client.from("youtube_playlists").update({ playlist_id: "PLforged" }).eq("user_id", owner.id).select();
    expect(changed.data ?? []).toEqual([]);
    const removed = await other.client.from("youtube_playlists").delete().eq("user_id", owner.id).select();
    expect(removed.data ?? []).toEqual([]);
    const marked = await other.client.from("youtube_synced_videos").insert({ user_id: owner.id, video_id: A });
    expect(marked.error).not.toBeNull();

    const { data } = await adminClient().from("youtube_playlists").select("playlist_id").eq("user_id", owner.id).single();
    expect(data!.playlist_id).toBe("PLinvented123");
    expect((await adminClient().from("youtube_synced_videos").select("video_id").eq("user_id", owner.id)).data).toEqual([]);
  });

  test("a manual item's image is only ever a YouTube video id, once per owner", async () => {
    const insert = (u: TestUser, imageRef: string) =>
      u.client.from("items").insert({
        provider: "manual",
        media_type: "show",
        provider_id: randomUUID(),
        title: "Invented Clip",
        owner_id: u.id,
        image_ref: imageRef,
      });
    expect((await insert(owner, "https://evil.example/x.jpg")).error?.code).toBe("23514");
    expect((await insert(owner, A)).error).toBeNull();
    expect((await insert(owner, A)).error?.code).toBe("23505");
    // Another user may have the same video.
    expect((await insert(other, A)).error).toBeNull();
  });

  test("a sync adds each video as an own TV entry, in playlist order, after the TV already queued", async () => {
    const { data: earlier } = await owner.client
      .from("items")
      .insert({ provider: "manual", media_type: "show", provider_id: randomUUID(), title: "Invented Earlier Serial", owner_id: owner.id })
      .select("id")
      .single();
    await owner.client.from("library_entries").insert({ item_id: earlier!.id, item_media_type: "show", status: "backlog" });
    await savePlaylist(owner);

    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(3);

    const queue = await tvQueue(owner);
    expect(queue.map((e) => e.item!.title)).toEqual([
      "Invented Earlier Serial",
      "Invented Build: A Lighthouse in Forty Minutes",
      "Invented Speedrun Marathon",
      "Invented Live Stream",
    ]);
    expect(queue.every((e) => e.status === "backlog" && e.item!.provider === "manual")).toBe(true);
    expect(queue.slice(1).map((e) => [e.item!.image_ref, e.item!.length_note])).toEqual([
      [A, "42 min · Invented Workshop"],
      [B, "2 h 5 min · Invented Runs"],
      [C, "Invented Live"],
    ]);
  });

  test("a sync never adds a video twice, and never re-adds one the user removed", async () => {
    await savePlaylist(owner);
    await syncPlaylist(owner.client, owner.id, { force: true });
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(0);

    const removed = (await tvQueue(owner)).find((e) => e.item!.image_ref === B)!;
    await deleteEntry(owner.client, owner.id, removed.id);
    // Removing an own TV entry removes its item too.
    expect((await owner.client.from("items").select("id").eq("owner_id", owner.id).eq("image_ref", B)).data).toEqual([]);

    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(0);
    expect((await tvQueue(owner)).map((e) => e.item!.image_ref)).toEqual([A, C]);
  });

  test("without force, a sync runs at most once an hour and asks YouTube nothing in between", async () => {
    await savePlaylist(owner);
    expect(await syncPlaylist(owner.client, owner.id)).toBe(3);
    youtubeCalls = [];
    playlist = [A, B, C, "vidDDDDDDD4"];
    expect(await syncPlaylist(owner.client, owner.id)).toBeNull();
    expect(youtubeCalls).toEqual([]);

    // An hour later it runs again.
    await adminClient()
      .from("youtube_playlists")
      .update({ synced_at: new Date(Date.now() - 61 * 60 * 1000).toISOString() })
      .eq("user_id", owner.id);
    expect(await syncPlaylist(owner.client, owner.id)).toBe(0); // the new id isn't a fixture video, so it's skipped
    expect(youtubeCalls.length).toBeGreaterThan(0);
  });

  test("a long playlist comes in 200 videos a sync, and a video added at its end still arrives", async () => {
    const long = (n: number) => `long${String(n).padStart(7, "0")}`;
    playlist = Array.from({ length: 250 }, (_, i) => long(i));
    await savePlaylist(owner);
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(200);
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(50);
    playlist.push(long(250));
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(1);
    const queue = await tvQueue(owner);
    expect(queue).toHaveLength(251);
    expect(queue.at(-1)!.item!.image_ref).toBe(long(250));
  });

  test("two syncs at once (a double-click, two tabs) both succeed and add each video once", async () => {
    await savePlaylist(owner);
    const results = await Promise.all([
      syncPlaylist(owner.client, owner.id, { force: true }),
      syncPlaylist(owner.client, owner.id, { force: true }),
    ]);
    expect(results.reduce((a, b) => a! + b!, 0)).toBe(3);
    expect((await tvQueue(owner)).map((e) => e.item!.image_ref).sort()).toEqual([A, B, C]);
  });

  test("the same link pasted twice at once adds it once, and neither fails", async () => {
    const results = await Promise.all([addVideo(owner.client, owner.id, A), addVideo(owner.client, owner.id, A)]);
    expect(results.sort()).toEqual(expect.arrayContaining(["added"]));
    expect(results.every((r) => r === "added" || r === "already")).toBe(true);
    expect(await tvQueue(owner)).toHaveLength(1);
  });

  test("with no playlist saved, a sync does nothing", async () => {
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBeNull();
    expect(youtubeCalls).toEqual([]);
  });

  test("INV-003: a video leaving the playlist keeps its entry, status and all", async () => {
    await savePlaylist(owner);
    await syncPlaylist(owner.client, owner.id, { force: true });
    const a = (await tvQueue(owner)).find((e) => e.item!.image_ref === A)!;
    await owner.client.from("library_entries").update({ status: "in_progress" }).eq("id", a.id);

    playlist = [C];
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(0);
    const after = await tvQueue(owner);
    expect(after.map((e) => [e.item!.image_ref, e.status])).toEqual(
      expect.arrayContaining([
        [A, "in_progress"],
        [B, "backlog"],
        [C, "backlog"],
      ]),
    );
  });

  test("a pasted video is added once, and a sync doesn't add it again", async () => {
    expect(await addVideo(owner.client, owner.id, B)).toBe("added");
    expect(await addVideo(owner.client, owner.id, B)).toBe("already");
    await savePlaylist(owner);
    expect(await syncPlaylist(owner.client, owner.id, { force: true })).toBe(2);
    expect((await tvQueue(owner)).map((e) => e.item!.image_ref)).toEqual([B, A, C]);
  });

  test("pasting a video again after removing it adds it back: that's the user's own choice", async () => {
    await addVideo(owner.client, owner.id, A);
    await deleteEntry(owner.client, owner.id, (await tvQueue(owner))[0].id);
    expect(await addVideo(owner.client, owner.id, A)).toBe("added");
    expect(await tvQueue(owner)).toHaveLength(1);
  });

  test("a video YouTube doesn't know is reported, and nothing is written", async () => {
    expect(await addVideo(owner.client, owner.id, "vidGONEGONE")).toBe("missing");
    expect(await tvQueue(owner)).toEqual([]);
  });
});
