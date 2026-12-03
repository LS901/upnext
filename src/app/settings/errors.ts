export const WATCH_DOWN = "Streaming services can't be loaded right now. Try again later.";

const PROFILE_ERRORS: Record<string, string> = {
  username: "Use 3 to 30 lowercase letters, numbers or hyphens, starting and ending with a letter or number.",
  "username-taken": "That username is taken. Try another.",
};

const WATCH_ERRORS: Record<string, string> = {
  "watch-region": "Pick a country from the list.",
  "watch-down": WATCH_DOWN,
};

/** The `?error=` key's message for each section, by key, so one section's error never shows in another. */
export function sectionErrors(key: string | undefined): { profile: string | null; watch: string | null } {
  const k = key ?? "";
  return { profile: PROFILE_ERRORS[k] ?? null, watch: WATCH_ERRORS[k] ?? null };
}
