"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { importItem, type ImportedItem } from "@/lib/catalogue/import";
import { ProviderError, type MediaType, type Provider } from "@/lib/providers/types";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { text, texts } from "@/app/form-data";
import { parseSearch, pickerHref, searchHref } from "./params";
import type { BookVersion } from "@/lib/library/in-library";
import { safeReturnTo } from "@/lib/library/return-to";
import { logProviderFailure, OWN_LENGTH_MAX, OWN_TITLE_MAX, PROVIDER_ID } from "./shared";
import { YouTubeError } from "@/lib/providers/youtube";
import { parseVideoLink } from "@/lib/youtube/ids";
import { addVideo, logSyncFailure } from "@/lib/youtube/sync";

type NewEntry = Pick<
  Database["public"]["Tables"]["library_entries"]["Insert"],
  "item_id" | "item_media_type" | "season_id" | "book_version"
>;

const SEASON_NUMBER = /^\d{1,4}$/;

// Adds a movie, game or book to the signed-in user's Backlog. Only the provider,
// its id and, for a book, the version come from the form: importItem fetches
// everything else itself.
export async function addItem(formData: FormData) {
  const provider = text(formData, "provider");
  const mediaType = text(formData, "mediaType");
  const providerId = text(formData, "providerId");
  const valid =
    ((provider === "tmdb" && mediaType === "movie") ||
      (provider === "igdb" && mediaType === "game") ||
      (provider === "hardcover" && mediaType === "book")) &&
    PROVIDER_ID.test(providerId);
  if (!valid) throw new Error("Not an item that can be added.");
  // A book is added as print or as an audiobook; other types have no version.
  const version = text(formData, "version");
  if (mediaType === "book" && version !== "print" && version !== "audio") {
    throw new Error("A book needs a version: print or audio.");
  }

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const search = parseSearch({ q: text(formData, "q"), exclude: texts(formData, "exclude") });
  await addEntries(
    provider,
    mediaType,
    providerId,
    user.id,
    (imported) => [
      mediaType === "book"
        ? { item_id: imported.itemId, item_media_type: mediaType, book_version: version as BookVersion }
        : { item_id: imported.itemId, item_media_type: mediaType },
    ],
    searchHref(search, { failed: provider }),
  );
  redirect(safeReturnTo(text(formData, "returnTo")) ?? searchHref(search, { added: "1" }));
}

// Adds the chosen seasons of a TMDB show to the signed-in user's Backlog.
export async function addSeasons(formData: FormData) {
  const tmdbId = text(formData, "tmdbId");
  if (!PROVIDER_ID.test(tmdbId)) throw new Error("Not a show that can be added.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const search = parseSearch({ q: text(formData, "q"), exclude: texts(formData, "exclude") });
  const chosen = new Set(
    texts(formData, "season")
      .filter((s) => SEASON_NUMBER.test(s))
      .map(Number),
  );
  if (!chosen.size) redirect(pickerHref(tmdbId, search));

  await addEntries(
    "tmdb",
    "show",
    tmdbId,
    user.id,
    // Numbers the catalogue doesn't hold are ignored.
    (imported) => imported.seasons.filter((s) => chosen.has(s.number)).map((s) => ({ season_id: s.id })),
    pickerHref(tmdbId, search, { failed: "tmdb" }),
  );
  redirect(searchHref(search, { added: "1" }));
}

const OWN_TYPES = ["movie", "show", "game", "book", "other"] as const;
type OwnType = (typeof OWN_TYPES)[number];
const isOwnType = (value: string): value is OwnType => (OWN_TYPES as readonly string[]).includes(value);

// Counted in characters (code points), as the database counts the length note.
const chars = (value: string) => Array.from(value).length;

// Adds the user's own entry (Other) to their Up next: a manual item owned by the
// user, then a Backlog entry on it, both through the user's own client so RLS
// applies (INV-001, INV-002). Nothing is sent to a provider, and nothing from the
// form but the title, the type and the length note is read; a YouTube video link
// as the title instead sends YouTube that video's id, and nothing else (INV-006). Invalid input goes back to the
// search with a message and the search kept.
export async function addOwnEntry(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const search = parseSearch({ q: text(formData, "q"), exclude: texts(formData, "exclude") });
  const title = text(formData, "title").trim();
  const lengthNote = text(formData, "lengthNote").trim();
  const type = text(formData, "mediaType") || "other";
  if (!title || chars(title) > OWN_TITLE_MAX || !isOwnType(type)) redirect(searchHref(search, { error: "own-entry" }));
  if (chars(lengthNote) > OWN_LENGTH_MAX) redirect(searchHref(search, { error: "own-length" }));

  const supabase = await createClient();

  // A YouTube link as the title adds that video as TV (owner said, 2026-12-03),
  // with its title, channel, length and thumbnail from YouTube.
  const videoId = parseVideoLink(title);
  if (videoId) {
    let outcome: Awaited<ReturnType<typeof addVideo>>;
    try {
      outcome = await addVideo(supabase, user.id, videoId);
    } catch (err) {
      if (!(err instanceof YouTubeError)) throw err;
      logSyncFailure(err);
      redirect(searchHref(search, { error: "youtube-down" }));
    }
    redirect(searchHref(search, outcome === "missing" ? { error: "youtube-missing" } : { added: "1" }));
  }

  const { data: item, error } = await supabase
    .from("items")
    .insert({
      provider: "manual",
      media_type: type,
      provider_id: randomUUID(),
      title,
      length_note: lengthNote || null,
      owner_id: user.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Couldn't add to the library: ${error.message}`, { cause: error });

  const { error: entryError } = await supabase
    .from("library_entries")
    .insert({
      item_id: item.id,
      item_media_type: type,
      // An own book is print, as the database requires.
      ...(type === "book" ? { book_version: "print" as const } : {}),
      user_id: user.id,
      status: "backlog",
    });
  if (entryError) {
    // Don't leave an item with no entry behind.
    await supabase.from("items").delete().eq("id", item.id).eq("owner_id", user.id);
    throw new Error(`Couldn't add to the library: ${entryError.message}`, { cause: entryError });
  }
  redirect(searchHref(search, { added: "1" }));
}

// Imports the item, then inserts the entries as the user (RLS applies,
// INV-001). A duplicate means it's already in the library, which is success
// (INV-008). If the weekly refresh pruned the item between the import and the
// insert (23503), import it once more and retry once.
async function addEntries(
  provider: Provider,
  mediaType: MediaType,
  providerId: string,
  userId: string,
  entriesFor: (imported: ImportedItem) => NewEntry[],
  failedUrl: string,
): Promise<void> {
  const supabase = await createClient();

  for (let attempt = 1; ; attempt++) {
    let imported: ImportedItem;
    try {
      imported = await importItem(provider, mediaType, providerId);
    } catch (err) {
      if (!(err instanceof ProviderError)) throw err;
      logProviderFailure(err);
      redirect(failedUrl);
    }

    let pruned = false;
    for (const entry of entriesFor(imported)) {
      const { error } = await supabase
        .from("library_entries")
        .insert({ ...entry, user_id: userId, status: "backlog" });
      if (!error || error.code === "23505") continue;
      if (error.code === "23503") {
        pruned = true;
        break;
      }
      throw new Error(`Couldn't add to the library: ${error.message}`, { cause: error });
    }
    if (!pruned) return;
    if (attempt === 2) throw new Error("The catalogue item was removed while it was being added.");
  }
}
