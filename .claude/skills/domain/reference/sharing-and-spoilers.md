Last reviewed: 2026-12-03

Sources: owner interview and follow-up, 2026-11-26 (Lewis); owner answers, 2026-11-26 (library-wide private switch stays, INV-009 confirmed); row-level security in `supabase/migrations/` (libraries, exclusions, notes, lists), `supabase/migrations/20261128140000_lists.sql` and the owner-queue build, 2026-11-28 (profiles, lists, notes, the privacy switch); synopses and the season reveal rule, 2026-12-03 (owner said, 2026-12-03; `src/lib/library/panel.ts` `synopsisShown`, `src/app/library/item/[itemId]/item-panel.tsx`, `e2e/watch-and-seasons.spec.ts`).

# Sharing and spoilers

## Visibility (owner said, 2026-11-26)

- **Public by default.** Other users, and signed-out visitors, can read a user's library: statuses, season progress, play counts and lists.
- **Opt out.** An owner can make their whole library private with one switch, labelled **Keep my library private** on `/settings`, and then nobody else sees it, its lists or its manual items. The switch stays alongside private lists (owner confirmed, 2026-11-26). In the database it is `profiles.library_private`.
- **Private lists.** Lists are public by default, and the owner can make any single list private (owner said, follow-up 2026-11-26). A public list is visible to others only while the owner's library is public as well (ruling Q0-d, 2026-11-28; owner may overrule).
- **Notes are always private**, even in a public library.
- **Sign-in is by email only** (magic link or 6-digit code). Google and other social sign-in were dropped (owner said, 2026-11-26). A user's email is never shown to others (INV-009, owner confirmed 2026-11-26).
- **Read-only.** Nobody but the owner ever changes a library (INV-001). Visibility rules are INV-002.

## Profiles, lists and settings (owner said, 2026-11-28, except where marked as a ruling)

- **Public profile** (`/u/{username}`): anyone, signed in or not, sees the username, the library read-only (status chips, tabs by type, In progress, the Up next queues, the other statuses; no buttons, forms, notes or play-again) and the owner's public lists. It never shows an email (INV-009) or a note. A **private library and an unknown username give the same answer**, "This library is private or doesn't exist.", with the same status, even to the owner while the library is private (ruling). The header's username links to the user's own profile.
- **Lists** (`/lists`, signed in): create a list (a name of 1 to 80 characters; a longer or empty name is refused with `Give the list a name of up to 80 characters.`), rename it, make it private or public, delete it (after ticking a confirmation) and see its count. A list holds the owner's own library entries in the order they were added; an entry is added from **Add to list** in its item panel and removed from the list's page. Deleting an entry removes it from every list, and the list stays. A list's page (`/lists/{id}`) shows its entries in order, with Remove for the owner and "A list by {username}" for others. A private list, a public list in a private library, an unknown id and a malformed id all read "This list is private or doesn't exist.".
- **Notes** are written from the **Note** field in an item's panel (up to 2,000 characters; saving an empty note deletes it). Nobody but the owner ever reads one: not on the profile, not on a list, not through the API (INV-002).
- **Settings** (`/settings`, signed in): the **username** (3 to 30 lowercase letters, numbers and hyphens, so never an email; a taken name is refused), the privacy switch and the genre pins (`metadata.md`). Genre pins are private to their owner even in a public library, and so are dismissed suggestions (`metadata.md`).
- **Spoilers on a profile:** a public profile shows only titles, statuses and counts, so INV-004 still holds (a profile never shows a synopsis, a season synopsis or where to watch, and never a user's country or services, INV-002).

## Spoilers (owner said, 2026-11-26)

- Shows are tracked per season (see `library-and-status.md`), so the boundary is the season.
- Season synopses, episode titles and stills for seasons after the user's current season progress are hidden unless the user opts in (INV-004).

## Synopses (owner said, 2026-12-03)

- **Always shown:** a movie's, game's or show's synopsis, under the title in the item panel. **Books never get one**, and neither do own entries or purged items.
- **Season synopses** appear only for tracked seasons in the panel. A season is **reached** when the user's entry for it is In progress, Paused, Finished or Dropped. A season's synopsis is **shown** when it was reached, or when it is numbered from 1 up to the highest reached season plus 1; with nothing reached, season 1 only. Specials (season 0) show only once reached (`synopsisShown`, `src/lib/library/panel.ts`; tests in `src/lib/library/panel.test.ts`, "synopsisShown follows progress").
- **Hidden** is a native `<details>` with the summary "Synopsis hidden to avoid spoilers. Show it" and the text inside, so it works without JavaScript. **The tap-to-reveal is not remembered**: a reload hides it again (test "a later season's synopsis is hidden until Show it" in `e2e/watch-and-seasons.spec.ts`).
- **Never a synopsis:** the season picker, Search results, Home cards and the Home spotlight, and public profiles.
- A season's synopsis is stored on the catalogue (`seasons.overview`), so the reveal rule is the only thing between it and the page: every place that prints one must go through `synopsisShown`.
- **A game's `storyline`** is never imported (`metadata.md`).

## Unconfirmed

- **Spoilers on someone else's library**: when viewing another user's library, are spoilers judged against the viewer's progress or hidden entirely? Probably the viewer's. Owner to confirm.
- **Spoiler opt-in**: per show, or one global setting? Owner to confirm.
