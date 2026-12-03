"use server";

import { redirect } from "next/navigation";
import { text } from "@/app/form-data";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { PROVIDER_ID } from "./shared";

/** What a recommendation card's Not interested form shows: the card, or the Undo in its place. */
export type SuggestionState = { hidden: boolean };

// Only what a recommendation row can show (the table checks the same pairs).
const PAIRS = [
  ["tmdb", "movie"],
  ["tmdb", "show"],
  ["igdb", "game"],
  ["hardcover", "book"],
] as const;

/**
 * Not interested (`hidden=1`) or its Undo (`hidden=0`) on a recommendation
 * card, for useActionState. Only the provider, type and id come from the
 * form, and they go to our database only, never a provider (INV-006). Writes
 * as the user (RLS applies, INV-001); a repeat is a quiet success. It doesn't
 * refresh the page, so the row stays put and Undo stays where the card was;
 * the next visit fills the row from further down the list.
 */
export async function setSuggestionHidden(_prev: SuggestionState, formData: FormData): Promise<SuggestionState> {
  const provider = text(formData, "provider");
  const mediaType = text(formData, "mediaType");
  const providerId = text(formData, "providerId");
  const hidden = text(formData, "hidden");
  const pair = PAIRS.find(([p, t]) => p === provider && t === mediaType);
  if (!pair || !PROVIDER_ID.test(providerId) || (hidden !== "1" && hidden !== "0")) {
    throw new Error("Not a suggestion that can be hidden.");
  }

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const [p, t] = pair;
  if (hidden === "1") {
    const { error } = await supabase
      .from("dismissed_suggestions")
      .insert({ user_id: user.id, provider: p, media_type: t, provider_id: providerId });
    if (error && error.code !== "23505") throw new Error(`Couldn't hide that suggestion: ${error.message}`, { cause: error });
    return { hidden: true };
  }
  const { error } = await supabase
    .from("dismissed_suggestions")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", p)
    .eq("media_type", t)
    .eq("provider_id", providerId);
  if (error) throw new Error(`Couldn't bring that suggestion back: ${error.message}`, { cause: error });
  return { hidden: false };
}
