// YouTube links and ids. Pure, so the search form, Settings and the library can
// all use them. A video id is always 11 characters of [A-Za-z0-9_-]; anything
// built into a URL here is checked against that first.

export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{2,64}$/;

/** Watch Later, Liked videos, Liked music and History: YouTube's API answers these with nothing. */
const UNREADABLE_PLAYLISTS = new Set(["WL", "LL", "LM", "HL"]);

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);

function toUrl(text: string): URL | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
}

/** The video id in a YouTube watch, youtu.be, Shorts or live link; null for anything else. */
export function parseVideoLink(text: string): string | null {
  const url = toUrl(text);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
  let id: string | null = null;
  if (url.hostname === "youtu.be") {
    id = url.pathname.slice(1);
  } else if (YOUTUBE_HOSTS.has(url.hostname)) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else id = /^\/(?:shorts|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null;
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

export type PlaylistLink = { ok: true; playlistId: string } | { ok: false; reason: "invalid" | "watch-later" };

/** The playlist id in a YouTube playlist link (or a bare id). Watch Later and the like are refused. */
export function parsePlaylistLink(text: string): PlaylistLink {
  const trimmed = text.trim();
  let id: string | null = null;
  if (PLAYLIST_ID.test(trimmed)) {
    id = trimmed;
  } else {
    const url = toUrl(trimmed);
    if (url && YOUTUBE_HOSTS.has(url.hostname)) id = url.searchParams.get("list");
  }
  if (!id || !PLAYLIST_ID.test(id)) return { ok: false, reason: "invalid" };
  if (UNREADABLE_PLAYLISTS.has(id)) return { ok: false, reason: "watch-later" };
  return { ok: true, playlistId: id };
}

/** The 16:9 thumbnail of a video (320x180, no letterbox bars); null unless the id is well formed. */
export function youtubeThumbnailUrl(videoId: string | null): string | null {
  return videoId && VIDEO_ID.test(videoId) ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null;
}

/** The video's page on YouTube; null unless the id is well formed. */
export function youtubeWatchUrl(videoId: string | null): string | null {
  return videoId && VIDEO_ID.test(videoId) ? `https://www.youtube.com/watch?v=${videoId}` : null;
}
