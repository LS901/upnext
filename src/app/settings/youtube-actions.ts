"use server";

import { redirect } from "next/navigation";
import { text } from "@/app/form-data";
import { getCurrentUser } from "@/lib/auth/current-user";
import { YouTubeError } from "@/lib/providers/youtube";
import { createClient } from "@/lib/supabase/server";
import { parsePlaylistLink } from "@/lib/youtube/ids";
import { logSyncFailure, syncPlaylist } from "@/lib/youtube/sync";

// The YouTube playlist on /settings. Both actions write as the user, to their
// own row (INV-001); every outcome comes back as `?youtube=` on /settings.

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Saves the playlist (from its link, or a bare id) and syncs it at once. An
 * empty link stops syncing: the playlist row goes, the videos already added
 * stay. Watch Later and the like are refused, since YouTube doesn't let apps
 * read them.
 */
export async function setYoutubePlaylist(formData: FormData) {
  const link = text(formData, "playlist").trim();

  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const supabase = await createClient();

  if (!link) {
    await removePlaylist(supabase, user.id);
    redirect("/settings?youtube=removed");
  }
  const parsed = parsePlaylistLink(link);
  if (!parsed.ok) redirect(`/settings?youtube=${parsed.reason}`);

  const previous = await supabase.from("youtube_playlists").select("playlist_id").eq("user_id", user.id).maybeSingle();
  if (previous.error) throw previous.error;
  const { error } = await supabase
    .from("youtube_playlists")
    .upsert({ user_id: user.id, playlist_id: parsed.playlistId, synced_at: null });
  if (error) throw error;
  await syncAndReport(supabase, user.id, { unreadable: () => restorePlaylist(supabase, user.id, previous.data?.playlist_id ?? null) });
}

/** "Sync now": syncs the saved playlist whatever the hour. */
export async function syncYoutubeNow() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await syncAndReport(await createClient(), user.id, {});
}

async function removePlaylist(supabase: Client, userId: string): Promise<void> {
  const { error } = await supabase.from("youtube_playlists").delete().eq("user_id", userId);
  if (error) throw error;
}

/**
 * After a new playlist turns out unreadable: back to the one saved before (a
 * mistyped replacement shouldn't lose a working playlist), or none.
 */
async function restorePlaylist(supabase: Client, userId: string, previousId: string | null): Promise<void> {
  if (!previousId) return removePlaylist(supabase, userId);
  const { error } = await supabase.from("youtube_playlists").upsert({ user_id: userId, playlist_id: previousId });
  if (error) throw error;
}

async function syncAndReport(supabase: Client, userId: string, { unreadable }: { unreadable?: () => Promise<void> }): Promise<never> {
  let added: number | null;
  try {
    added = await syncPlaylist(supabase, userId, { force: true });
  } catch (err) {
    if (!(err instanceof YouTubeError)) throw err;
    logSyncFailure(err);
    // A playlist that's private or gone isn't kept when it's just been saved:
    // Home would only fail on it every hour. YouTube answers 404 for a missing
    // one and can answer 403 for one it won't share; a 403 can also be the key
    // or the quota, so on Sync now (a playlist that worked before) it reads as down.
    if (err.status === 404 || (unreadable && err.status === 403)) {
      if (unreadable) await unreadable();
      redirect("/settings?youtube=not-found");
    }
    redirect("/settings?youtube=down");
  }
  if (added === null) redirect("/settings");
  redirect(`/settings?youtube=synced&added=${added}`);
}
