import "server-only";
import { VIDEO_ID } from "@/lib/youtube/ids";

// YouTube Data API v3, read with an API key: public and unlisted playlists and
// video details only. Watch Later and History aren't readable through the API at
// all (YouTube returns them empty), and a private playlist would need the user's
// Google sign-in, which upnext doesn't do.
//
// Requests carry only playlist and video ids (INV-006). The key goes in a header,
// never the URL, which logs keep. Errors carry the HTTP status only.

const DEFAULT_URL = "https://www.googleapis.com/youtube/v3";
const REQUEST_TIMEOUT_MS = 5000;
const PAGE_SIZE = 50;
/** A playlist is read up to this many pages (1,000 videos), 1 quota unit each. */
const MAX_PAGES = 20;

export class YouTubeError extends Error {
  status: number | null;

  constructor(status: number | null) {
    super(`YouTube request failed${status ? ` (${status})` : ""}`);
    this.name = "YouTubeError";
    this.status = status;
  }
}

export type YouTubeVideo = {
  id: string;
  title: string;
  channel: string | null;
  /** Unknown (a live stream, a premiere) is null. */
  minutes: number | null;
};

type Json = Record<string, unknown>;

async function get(path: string, params: Record<string, string>): Promise<Json> {
  const key = (process.env.YOUTUBE_API_KEY ?? "").trim();
  if (!key) throw new YouTubeError(null);
  const url = new URL(`${process.env.YOUTUBE_API_BASE_URL || DEFAULT_URL}/${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json", "X-goog-api-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new YouTubeError(null);
  }
  if (!res.ok) throw new YouTubeError(res.status);
  try {
    return (await res.json()) as Json;
  } catch {
    throw new YouTubeError(res.status);
  }
}

const items = (body: Json): Json[] => (Array.isArray(body.items) ? (body.items as Json[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** The playlist's video ids, in playlist order, each once; ids that aren't well formed are dropped. */
export async function getPlaylistVideoIds(playlistId: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await get("playlistItems", {
      part: "contentDetails",
      maxResults: String(PAGE_SIZE),
      playlistId,
      ...(pageToken ? { pageToken } : {}),
    });
    for (const item of items(body)) {
      const id = str((item.contentDetails as Json | undefined)?.videoId);
      if (id && VIDEO_ID.test(id) && !ids.includes(id)) ids.push(id);
    }
    pageToken = str(body.nextPageToken);
    if (!pageToken) break;
  }
  return ids;
}

/** Each video's title, channel and length, in the order asked; a video YouTube doesn't return is left out. */
export async function getVideos(ids: string[]): Promise<YouTubeVideo[]> {
  const found = new Map<string, YouTubeVideo>();
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const body = await get("videos", { part: "snippet,contentDetails", id: ids.slice(i, i + PAGE_SIZE).join(",") });
    for (const item of items(body)) {
      const id = str(item.id);
      const snippet = (item.snippet ?? {}) as Json;
      const title = str(snippet.title);
      if (!id || !title) continue;
      found.set(id, {
        id,
        title,
        channel: str(snippet.channelTitle),
        minutes: parseDuration((item.contentDetails as Json | undefined)?.duration),
      });
    }
  }
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** An ISO 8601 duration ("PT41M30S") in minutes, at least 1; zero, missing or malformed is null. */
export function parseDuration(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return null;
  const [days, hours, mins, secs] = m.slice(1).map((n) => Number(n ?? 0));
  const seconds = ((days * 24 + hours) * 60 + mins) * 60 + secs;
  return seconds > 0 ? Math.max(1, seconds / 60) : null;
}
