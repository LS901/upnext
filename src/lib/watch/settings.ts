import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { DEFAULT_REGION } from "./availability";

type Client = SupabaseClient<Database>;

/** The user's country and services; GB and none until they save (INV-001: filtered on user_id). */
export async function getWatchSettings(
  supabase: Client,
  userId: string,
): Promise<{ region: string; serviceIds: number[] }> {
  const { data, error } = await supabase
    .from("user_watch_services")
    .select("region, provider_ids")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return { region: data?.region ?? DEFAULT_REGION, serviceIds: data?.provider_ids ?? [] };
}

/** Saves the user's own row; saving the same values again is a quiet success. */
export async function saveWatchSettings(
  supabase: Client,
  userId: string,
  region: string,
  serviceIds: number[],
): Promise<void> {
  const { error } = await supabase
    .from("user_watch_services")
    .upsert({ user_id: userId, region, provider_ids: serviceIds, updated_at: new Date().toISOString() });
  if (error) throw error;
}
