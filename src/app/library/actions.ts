"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { text, texts } from "@/app/form-data";
import { getCurrentUser } from "@/lib/auth/current-user";
import { excludeSeason, setBookExclusions as saveBookExclusions, setSeasonExclusions as saveSeasonExclusions } from "@/lib/library/exclusions";
import { NOTE_MAX, saveEntryNote } from "@/lib/library/notes";
import { addSeasonEntry, deleteEntry, playEntryAgain, setEntryStatus } from "@/lib/library/queries";
import { isEntryStatus } from "@/lib/library/status";
import { safeReturnTo } from "@/lib/library/return-to";
import { placeInUpNext } from "@/lib/library/up-next";
import { HIDDEN_COOKIE, hiddenFromShown } from "@/lib/library/up-next-order";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Both write as the user: RLS lets them touch only their own entries
// (INV-001). A status change to an entry they don't own changes nothing,
// which throws; a remove of one that's gone (or not theirs) is a no-op.

export async function setStatus(formData: FormData) {
  const entryId = text(formData, "entryId");
  const status = text(formData, "status");
  if (!UUID.test(entryId) || !isEntryStatus(status)) throw new Error("Not a status change that can be made.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await setEntryStatus(await createClient(), user.id, entryId, status);
  refresh();
}

export async function removeEntry(formData: FormData) {
  const entryId = text(formData, "entryId");
  if (!UUID.test(entryId)) throw new Error("Not an entry that can be removed.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await deleteEntry(await createClient(), user.id, entryId);
  const returnTo = safeReturnTo(text(formData, "returnTo"));
  if (returnTo) redirect(returnTo);
  refresh();
}

const RETAG_TYPES = ["movie", "show", "game", "book", "other"] as const;

/**
 * Changes the type of one of the user's own entries (a manual item). The
 * database does it in one step and keeps the note, status, play count and list
 * places; it refuses an item the user doesn't own.
 */
export async function retagEntry(formData: FormData) {
  const itemId = text(formData, "itemId");
  const mediaType = text(formData, "mediaType");
  const type = RETAG_TYPES.find((t) => t === mediaType);
  if (!UUID.test(itemId) || !type) throw new Error("Not a type change that can be made.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { error } = await (await createClient()).rpc("retag_manual_item", { p_item_id: itemId, p_media_type: type });
  if (error) throw new Error(`Couldn't change the type: ${error.message}`, { cause: error });
  refresh();
}

/** "Watched again" and its kin. `expected` is the count the page showed; a repeat changes nothing. */
export async function playAgain(formData: FormData) {
  const entryId = text(formData, "entryId");
  const expected = Number(text(formData, "expected"));
  if (!UUID.test(entryId) || !Number.isSafeInteger(expected) || expected < 0) {
    throw new Error("Not a play that can be counted.");
  }

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await playEntryAgain(await createClient(), user.id, entryId, expected);
  refresh();
}

/**
 * The "Note" box on a row: saves the user's private note on their entry
 * (INV-002: only ever the owner reads it). An empty or blank note deletes it.
 * The box holds 2000 characters, so a longer one is a forged request.
 */
export async function saveNote(formData: FormData) {
  const entryId = text(formData, "entryId");
  const body = text(formData, "body").trim();
  if (!UUID.test(entryId)) throw new Error("Not a note that can be saved.");
  if (Array.from(body).length > NOTE_MAX) throw new Error(`A note holds up to ${NOTE_MAX} characters.`);

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await saveEntryNote(await createClient(), user.id, entryId, body);
  refresh();
}

/**
 * The "Progress" control on a show row: `counted` holds the ticked seasons, and
 * the user's exclusions for the show become exactly the rest. A repeat saves
 * the same rows. Ids that aren't the show's seasons are ignored.
 */
export async function setSeasonExclusions(formData: FormData) {
  const showId = text(formData, "showId");
  const counted = texts(formData, "counted");
  if (!UUID.test(showId) || !counted.every((id) => UUID.test(id))) throw new Error("Not a progress change that can be made.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await saveSeasonExclusions(await createClient(), user.id, showId, counted);
  refresh();
}

/** The same for a series row's books. */
export async function setBookExclusions(formData: FormData) {
  const seriesId = text(formData, "seriesId");
  const counted = texts(formData, "counted");
  if (!UUID.test(seriesId) || !counted.every((id) => UUID.test(id))) throw new Error("Not a progress change that can be made.");

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await saveBookExclusions(await createClient(), user.id, seriesId, counted);
  refresh();
}

// Up next (one queue per media type, holding every Backlog entry; the database
// adds and removes entries as their status changes, so the only Up next write
// here is a reorder). The same rules: valid ids first, then the signed-in user,
// then writes through the user's own client.

const NOT_UP_NEXT = "Not an Up next change that can be made.";

async function signedIn() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return { userId: user.id, supabase: await createClient() };
}

function entryIdFrom(formData: FormData): string {
  const entryId = text(formData, "entryId");
  if (!UUID.test(entryId)) throw new Error(NOT_UP_NEXT);
  return entryId;
}

/**
 * A drag, or a Move up / Move down / Move to top button: `beforeId` is the
 * entry to land just above, or empty for the end. The target is exact, so a
 * repeat (a double-click, a stale page) lands in the same place.
 */
export async function placeUpNext(formData: FormData) {
  const entryId = entryIdFrom(formData);
  const before = text(formData, "beforeId");
  if (before !== "" && !UUID.test(before)) throw new Error(NOT_UP_NEXT);
  const { supabase, userId } = await signedIn();
  await placeInUpNext(supabase, userId, entryId, before || null);
  refresh();
}

/** The "Show" checkboxes above the queues, remembered on this device for a year. */
export async function setUpNextVisibility(formData: FormData) {
  (await cookies()).set(HIDDEN_COOKIE, hiddenFromShown(texts(formData, "show")), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    secure: process.env.NODE_ENV === "production",
  });
  // Setting a cookie in an action re-renders the page; no refresh() needed.
}

/** "Add to Up next" on a New seasons row: the season goes to the bottom of the TV queue. A repeat is a quiet success. */
export async function addNewSeason(formData: FormData) {
  const seasonId = text(formData, "seasonId");
  if (!UUID.test(seasonId)) return;

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await addSeasonEntry(await createClient(), user.id, seasonId);
  refresh();
}

/** "Skip" on a New seasons row: the season leaves the show's progress count and the list. Undo in the panel's Progress. */
export async function skipNewSeason(formData: FormData) {
  const seasonId = text(formData, "seasonId");
  if (!UUID.test(seasonId)) return;

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  await excludeSeason(await createClient(), user.id, seasonId);
  refresh();
}
