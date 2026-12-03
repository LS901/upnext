"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { text } from "@/app/form-data";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { PROVIDER_ID } from "./shared";

// Only what a recommendation row can show (the table checks the same pairs).
const PAIRS = [
  ["tmdb", "movie"],
  ["tmdb", "show"],
  ["igdb", "game"],
  ["hardcover", "book"],
] as const;

/**
 * Not interested (`hidden=1`) on a recommendation card, or the row's Undo
 * (`hidden=0`). Only the provider, type and id come from the form, and they
 * go to our database only, never a provider (INV-006). Writes as the user
 * (RLS applies, INV-001); a repeat is a quiet success. Then it refreshes the
 * page, so the row re-renders without the title and the next one in the pool
 * fills its end (or, after an Undo, the title comes back in its place).
 */
export async function setSuggestionHidden(formData: FormData): Promise<void> {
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
  } else {
    const { error } = await supabase
      .from("dismissed_suggestions")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", p)
      .eq("media_type", t)
      .eq("provider_id", providerId);
    if (error) throw new Error(`Couldn't bring that suggestion back: ${error.message}`, { cause: error });
  }
  refresh();
}
