import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDuration } from "@/lib/format/duration";
import { getPlaylistVideoIds, getVideos, YouTubeError, type YouTubeVideo } from "@/lib/providers/youtube";
import type { Database } from "@/lib/supabase/database.types";
import { fetchAllIn } from "@/lib/supabase/fetch-all";

// YouTube videos become the user's own TV entries: a manual item per video
// (image_ref = the video id) and an Up next entry on it. Every write goes
// through the user's own client, so RLS keeps it to their own rows (INV-001);
// no background job syncs anyone's playlist. YouTube is sent only playlist and
// video ids (INV-006).

type Client = SupabaseClient<Database>;

/** Home syncs a playlist at most this often. */
const SYNC_EVERY_MS = 60 * 60 * 1000;
/** One sync adds at most this many videos; the rest come in the next syncs. */
const MAX_ADD_PER_SYNC = 200;
// The longest title and length note of an own entry, in characters (code points).
const TITLE_MAX = 200;
const LENGTH_MAX = 100;

const clamp = (text: string, max: number) => Array.from(text).slice(0, max).join("");

/** "42 min · Channel", the length note of a video entry: what the library shows as its length. */
function lengthNote(video: YouTubeVideo): string | null {
  const parts = [video.minutes !== null ? formatDuration(video.minutes) : null, video.channel].filter(Boolean);
  return parts.length ? clamp(parts.join(" · "), LENGTH_MAX) : null;
}

/**
 * Adds the playlist's new videos to the user's TV Up next, in playlist order,
 * and returns how many it added (at most 200 a sync; the rest come in the next
 * syncs). A video is new if no sync or pasted link has
 * added it before, so a video the user removed is never added back (owner said,
 * 2026-12-03). A video that left the playlist keeps its entry (INV-003).
 *
 * Without `force` it runs at most once an hour: the update that moves
 * `synced_at` is the claim, so two tabs opening Home at once sync once. Null
 * means nothing ran (no playlist saved, or synced within the hour).
 */
export async function syncPlaylist(supabase: Client, userId: string, { force = false } = {}): Promise<number | null> {
  const now = Date.now();
  let claim = supabase.from("youtube_playlists").update({ synced_at: new Date(now).toISOString() }).eq("user_id", userId);
  if (!force) {
    const due = new Date(now - SYNC_EVERY_MS).toISOString();
    claim = claim.or(`synced_at.is.null,synced_at.lt."${due}"`);
  }
  const { data, error } = await claim.select("playlist_id");
  if (error) throw error;
  if (!data.length) return null;

  const ids = await getPlaylistVideoIds(data[0].playlist_id);
  const recorded = await recordedVideos(supabase, userId, ids);
  const fresh = ids.filter((id) => !recorded.has(id)).slice(0, MAX_ADD_PER_SYNC);
  if (!fresh.length) return 0;
  return addVideos(supabase, userId, await getVideos(fresh));
}

/**
 * Adds one video from a pasted link. Pasting is the user's own choice, so a
 * video they removed earlier is added again; one already in their library is a
 * quiet success. "missing": YouTube doesn't have it (or it's private).
 */
export async function addVideo(supabase: Client, userId: string, videoId: string): Promise<"added" | "already" | "missing"> {
  const { data, error } = await supabase
    .from("items")
    .select("id")
    .eq("owner_id", userId)
    .eq("image_ref", videoId)
    .limit(1);
  if (error) throw error;
  if (data.length) return "already";
  const videos = await getVideos([videoId]);
  if (!videos.length) return "missing";
  // 0 when another request added it meanwhile (the same link pasted twice at once).
  return (await addVideos(supabase, userId, videos)) ? "added" : "already";
}

/**
 * Home's sync: once an hour, before the dashboard reads the library. It never
 * breaks Home: a failure is logged (the status or error code only, INV-006) and
 * the dashboard renders without the new videos.
 */
export async function syncOnHome(supabase: Client, userId: string): Promise<void> {
  try {
    await syncPlaylist(supabase, userId);
  } catch (err) {
    logSyncFailure(err);
  }
}

export function logSyncFailure(err: unknown): void {
  if (err instanceof YouTubeError) {
    console.error(`YouTube request failed (status ${err.status ?? "none"})`);
  } else {
    const code = (err as { code?: unknown } | null)?.code;
    console.error(`YouTube sync failed (${typeof code === "string" ? code : err instanceof Error ? err.name : "unknown"})`);
  }
}

/** The ids among `ids` that a sync or a pasted link has already added for the user. */
async function recordedVideos(supabase: Client, userId: string, ids: string[]): Promise<Set<string>> {
  const rows = await fetchAllIn(ids, (chunk, from, to) =>
    supabase
      .from("youtube_synced_videos")
      .select("video_id")
      .eq("user_id", userId)
      .in("video_id", chunk)
      .order("video_id")
      .range(from, to),
  );
  return new Set(rows.map((r) => r.video_id));
}

/**
 * One manual TV item and one Up next entry per video, in the order given, so
 * they queue in that order. A video already in the library as an own item is
 * skipped. Every video is then recorded as added. Returns how many it added.
 *
 * Two requests adding the same video at once (a double-click, two tabs) race
 * between the check and the insert; the loser's insert fails as a whole on the
 * one-video-per-owner index (23505), so it checks again and adds only the rest.
 */
async function addVideos(supabase: Client, userId: string, videos: YouTubeVideo[]): Promise<number> {
  if (!videos.length) return 0;
  let added = 0;
  for (let attempt = 1; ; attempt++) {
    const have = await ownVideos(supabase, userId, videos.map((v) => v.id));
    const adding = videos.filter((v) => !have.has(v.id));
    if (!adding.length) break;
    const outcome = await insertVideos(supabase, userId, adding);
    if (outcome === "added") {
      added = adding.length;
      break;
    }
    if (attempt === 2) throw new Error("Couldn't add the videos: they kept changing while being added.");
  }

  const { error: recordError } = await supabase
    .from("youtube_synced_videos")
    .upsert(
      videos.map((v) => ({ user_id: userId, video_id: v.id })),
      { onConflict: "user_id,video_id", ignoreDuplicates: true },
    );
  if (recordError) throw recordError;
  return added;
}

/** The ids among `ids` the user already has an own item for. */
async function ownVideos(supabase: Client, userId: string, ids: string[]): Promise<Set<string | null>> {
  const rows = await fetchAllIn(ids, (chunk, from, to) =>
    supabase.from("items").select("image_ref").eq("owner_id", userId).in("image_ref", chunk).order("id").range(from, to),
  );
  return new Set(rows.map((r) => r.image_ref));
}

/** Inserts the items, then their entries; "raced" when another request added one of the videos first. */
async function insertVideos(supabase: Client, userId: string, videos: YouTubeVideo[]): Promise<"added" | "raced"> {
  const { data: items, error } = await supabase
    .from("items")
    .insert(
      videos.map((v) => ({
        provider: "manual" as const,
        media_type: "show" as const,
        provider_id: randomUUID(),
        title: clamp(v.title, TITLE_MAX),
        image_ref: v.id,
        length_note: lengthNote(v),
        owner_id: userId,
      })),
    )
    .select("id, image_ref");
  if (error?.code === "23505") return "raced";
  if (error) throw error;
  const itemFor = new Map(items.map((i) => [i.image_ref, i.id]));
  const { error: entryError } = await supabase.from("library_entries").insert(
    videos.map((v) => ({
      item_id: itemFor.get(v.id)!,
      item_media_type: "show" as const,
      user_id: userId,
      status: "backlog" as const,
    })),
  );
  if (entryError) {
    // Don't leave items with no entry behind.
    await supabase
      .from("items")
      .delete()
      .eq("owner_id", userId)
      .in(
        "id",
        items.map((i) => i.id),
      );
    throw entryError;
  }
  return "added";
}
