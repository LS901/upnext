Last reviewed: 2026-12-03

Sources: owner interview and follow-up, 2026-11-26 (Lewis); owner decisions on show progress and books, 2026-11-26; owner on audiobooks (a version under books, picked with a selector), 2026-11-26; owner decisions on books and Hardcover, 2026-11-27; schema in `supabase/migrations/20261127110000_book_enums.sql` and `20261127110100_books.sql`, and in `supabase/migrations/20261126082919_library_entries.sql`, `20261126083314_notes_and_exclusions.sql` and `20261126200000_up_next_order.sql` and `20261127090000_finished_at.sql`. The data model and its row-level security exist, and the My library page (`src/app/library/`, `src/lib/library/`) shows status and show progress, and the owner-queue build, 2026-11-28 (`supabase/migrations/20261128100100_manual_items.sql`, `20261128140000_lists.sql`, `src/lib/library/type-filter.ts`, `src/lib/library/exclusions.ts`, `src/lib/format/plays.ts`); the dashboard and library redesign, 2026-12-01 (owner said, 2026-12-01: tabs All first, typed own entries, a panel per item, one tile per show, started date and stats; `supabase/migrations/20261201100000_started_at_and_typed_own_entries.sql`, `src/app/dashboard/`, `src/app/library/page.tsx`, `src/app/library/item/[itemId]/`, `src/lib/library/tiles.ts`, `panel.ts`, `up-next.ts`); lists and public profiles are in `sharing-and-spoilers.md`; where to watch, new seasons and synopses, 2026-12-03 (owner said, 2026-12-03; `supabase/migrations/20261204100000_watch_and_synopses.sql`, `src/lib/watch/`, `src/lib/library/new-seasons.ts`, `src/lib/library/item-extras.ts`, `src/lib/library/panel.ts`, `src/app/dashboard/new-seasons.tsx`, `e2e/watch-and-seasons.spec.ts`).

# Library and status

Terms are defined in `glossary.md`. Examples are invented.

## What a library entry holds

- The item it is about (one item, one media type). A user has **at most one entry per item**: no duplicates (owner said, 2026-11-26; INV-008).
- For **movies and games**: one **status** for the item: Up next, In progress, Finished, Paused or Dropped. No progress below the item (owner said). A game's progress is its status.
- For **shows**: a status **per season**, from the same five. Never per-episode progress. Finishing a season marks only that season Finished, so finishing the last season does not finish anything else (owner said, 2026-11-26). A season is its own entity with its own entry; an entry points at a movie, a game or a season, never at a show (`library_entries` in the migration).
- A **play count**: rewatches and replays add to it on the same entry (owner said, 2026-11-26). For shows it is **per season**: a rewatch adds to that season's play count (owner said, 2026-11-26). See Play counts below.
- For **books** (see Books below): tracked like movies. One status per version, and the play count counts rereads (owner said, 2026-11-26).
- For **own entries** (see Own entries below): tracked like a movie or game, one status and a play count, whatever type the user gave them.
- The user's own fields: status, play count, notes, dates (`started_at`, `finished_at`; see Dates below). These belong to the user and must survive any metadata refresh (see `invariants.md`).
- **No user ratings.** upnext shows the providers' review scores as item info instead (owner said, 2026-11-26; see `metadata.md`).

## Statuses

| Status | Meaning |
|---|---|
| Up next (stored as `backlog`) | Want to, not started |
| In progress | Watching or playing now |
| Finished | Completed |
| Paused | On hold, intending to return |
| Dropped | Abandoned, kept for the record |

**Up next** is the first status and the ordered queue of everything not started: there is no separate Backlog list and no shortlist inside it (owner said, 2026-11-27, merging the two). The enum value stays `backlog`. The user orders it. There is **one queue per media type**: Movies, TV (single seasons and own TV entries), Games, Books (a book's print and audio entries queue together under Books) and Other. The TV queue also holds the user's own entries tagged TV, after the seasons already there (owner said, 2026-12-01). Each queue is ordered on its own, and an entry never moves into another type's queue (owner said, 2026-11-26). It holds items and single seasons: one season of a show can be up next, and someone can track only season 5 of a show, for example an anthology (owner said, 2026-11-26). In the database it is `up_next_position`, set exactly while the status is `backlog` (a check), and given by the `library_entries_queue_backlog` trigger, so the app never sets it on add.

## Up next

Owner said, 2026-11-26, except where marked as a ruling.

- **Leaving Up next**: an entry drops off its queue when it moves to any status other than Up next. The trigger clears `up_next_position`, which the schema check also requires. No old position is stored.
- **Adding and putting back**: a new entry, and an entry moved back to Up next from Paused, Dropped or any other status, goes to the bottom of its type's queue (the trigger does this).
- **Reordering is free**: the user can move any Up next entry to any position in its queue, at any time, as often as they like; nothing is fixed in place.
- **Where the queues live** (owner said, 2026-12-01): the Up next queues, their reordering and the **Show** boxes are on **Home**, not My library (see Home dashboard). My library is a poster grid with no queue UI; an Up next entry shows there as an ordinary tile with an "Up next" chip.
- Every Up next entry is in its queue; there is no Add to Up next. **Start** moves it to In progress and so off the queue. **Remove** deletes the entry and lives in the item's panel (see The item panel).
- A queue is reordered with **Move up**, **Move down** and **Move to top** buttons, and by **drag and drop**, unchanged from before. A queued TV season is titled with its show and season, such as "Example Show · Season 2" (ruling, 2026-11-27, from review; owner may overrule).
- There is no Backlog group: a not-started entry is in its queue and is never missing from its type.

## Home dashboard

Owner said, 2026-11-27 (the sections) and 2026-12-01 (one dashboard per type).

- Signed in, Home is a **view of the user's own library** and nothing else. It never shows another user's entries. Signed out, Home is a landing page that points to Sign in.
- **Tabs:** `All` first, then Movies, TV, Games and Books (Other only while it has entries). Each tab is a full dashboard for that type (owner said, 2026-12-01).
- **Layout from `lg` up:** the tabs, a slim **stat strip** (Up next count and time left, In progress, Finished), the **In progress spotlight** at full width, then a row of **Up next** (4 of 12 columns), **Release radar** (3) and **Recommended** (5), then **Recently finished** at full width. Below `lg` everything stacks in that order, and nothing scrolls sideways at 390px.
- **In progress spotlight:** a card per in-progress item, with a show's in-progress seasons and a book's versions grouped under it. Each card shows the cover, title, the type (and the book version or season), the **started date**, a progress bar for a show or series (a book's with its series name), the length (for a show, the runtime of its In progress seasons, else of its queued ones; ruling, 2026-12-01), the play count, the score and genre chips, and links to the item's panel. No synopsis or episode titles (INV-004). An entry started before `started_at` existed shows no started date (see Dates).
- **Up next on a type tab:** the **whole queue** of that type, in a panel that scrolls on its own, with drag and drop, **Move up**, **Move down**, **Move to top** and **Start**; the title links to the panel. This is where reordering lives.
- **Up next on All:** each type's top 3 with **Start**, the **Show** checkboxes (each type's queue shown or hidden; remembered on that device, each box showing its queue's count) and a **Reorder** link to that type's tab. The Show boxes live only here now and hide nothing on My library (ruling, 2026-12-01; owner may overrule). The stat strip follows the same hidden rule as the cards, so the Up next count on All never counts a queue the cards hide.
- **New seasons** (owner said, 2026-12-03, except where marked as a ruling; `getNewSeasons` in `src/lib/library/dashboard.ts`, the pure `pickNewSeasons` in `src/lib/library/new-seasons.ts`, `src/app/dashboard/new-seasons.tsx`): a section below Release radar in the same column, on **All and TV only**, and not rendered when empty. A show is **followed** while at least one of the user's season entries for it isn't Dropped. A season of a followed show is **new** when it is numbered 1 or more, its number is **above the highest season the user tracks** for that show (any status), it isn't in the user's library or excluded, and its air date is null (announced, no date), in the future, or within the last 90 days. So adding season 3 alone removes season 2 from the row (test "adding season 3 alone removes season 2 from New seasons" in `e2e/watch-and-seasons.spec.ts`); the number-above-highest rule and the 90 days are rulings, 2026-12-03 (owner may overrule). Order: aired newest first, then upcoming soonest, then undated; at most 8. Each row has the poster, "Show · Season N", "Aired 2 Nov", "Airs 12 Mar 2027 · in 3 months" or "Date not announced", and two plain-form buttons: **Add to Up next** (`addNewSeason`: inserts a `backlog` entry; a repeat is a quiet success, INV-008) and **Skip** (`skipNewSeason`: adds a progress exclusion, so the season leaves the row and the show's count; undo is the panel's Progress disclosure). In-app only: **no push or email** (owner said, 2026-12-03). It ignores the Up next "Show" cookie on All (ruling, 2026-12-03; owner may overrule). Tests: `src/lib/library/new-seasons.test.ts`, `supabase/tests/new-seasons.test.ts` (Add and Skip touch only the caller's rows) and "New seasons offers season N of a followed show: Add puts it in Up next, Skip removes it" in `e2e/watch-and-seasons.spec.ts`.
- **On my services** (owner said, 2026-12-03; `src/lib/watch/queue-filter.ts`, `queue-providers.ts`, `src/app/dashboard/up-next-queue.tsx`): on the **Movies and TV** tabs, an "On my services" link toggles `?services=1`; the other tabs and All ignore it. While on, the Up next queue shows only entries whose item (for a season, its show) is on one of the user's services in their country through flatrate, free, ads **or rent**; buy-only doesn't count. A rent-only match gets a **Rent** chip; one that also streams on the user's services gets none. Reorder controls are hidden: the queue shows Start only, plus "Showing N of M. Clear the filter to reorder." Own entries (YouTube videos too) and items imported before this change have no provider data, so the filter hides them. With no services saved the link reads "Pick your services" and goes to Settings. Tests: `src/lib/watch/queue-filter.test.ts`, and "Settings saves services; Movies 'On my services' keeps rent-only with a Rent chip and drops buy-only" and "a filter with no matches says so, and the other tabs and All ignore services=1" in `e2e/watch-and-seasons.spec.ts`.
- **Release radar:** Up next entries only, whose movie or game release date, or season air date, is after today (in UTC), soonest first, at most 8, narrowed to the tab. Entries with no date are left out. IGDB dates for unreleased games can be placeholders, and are shown as given.
- **Recommended:** genre rows built from the user's library, **In progress items included**: pinned genres first, then the genres of the In progress items, then the library's top genres. Up to 2 rows on a type tab and up to 3 across types on All. Items already in the library are left out. When no row comes back (a provider is down, or everything suggested is already in the library), the column reads "Suggestions are unavailable right now." (ruling, 2026-12-01; owner may overrule). Provider requests never carry anything about the user (INV-006).
- **Recently finished** lists Finished entries, newest `finished_at` first, narrowed to the tab. On TV that is finished seasons and own TV entries, the TV queue's rule.

## Shows have no status of their own

A show has **no status of its own**. Its seasons carry the statuses, and a **progress summary** such as "2 of 4 seasons finished" is derived from them (owner said, 2026-11-26):

- Every season of the show counts by default.
- The user can **exclude** specific seasons from the count, for example the seasons of an anthology they don't plan to watch. Excluding a season never changes its entry, and a user can exclude a season they never added (`progress_exclusions`).
- Denominator: the show's seasons minus the user's exclusions. Numerator: the user's Finished season entries that aren't excluded.
- A **newly aired season is untracked** until the user adds it; it doesn't appear in Up next on its own (owner said, 2026-11-26).

The summary is computed by `showProgress` (`src/lib/library/progress.ts`) and shown in the show's panel and on its Home spotlight card. **Specials (TMDB season 0) are left out of the count** (ruling, owner may overrule): only seasons numbered 1 or more count. Exclusions are set from a **Progress** disclosure in the show's or series' panel (see Progress exclusions below).

## Books

Books are the **fourth media type**, from Hardcover (`metadata.md`). Owner said, 2026-11-26 and 2026-11-27, except where marked as a ruling.

- A book is tracked like a movie: one status per version, and a play count for rereads.
- **Versions:** each book entry is **print** (paper and ebook, no label) or **audio** (labelled `Audiobook`). Print and audio are separate entries with their own status and play count, and a user can track both at once. INV-008 holds per item and version. The audiobook is added with a selector when adding a book, and a double-click or a repeat add leaves one entry.
- **Queue:** books sit in the **Books** Up next queue; print and audio entries share it and are ordered together.
- **A book series works like a show**: each book is its own entity with its own status, and series progress such as "3 of 7 read" is derived, with exclusions (`book_exclusions`). A series has no status of its own.
- **Series progress rule** (`seriesProgress`, `src/lib/library/series-progress.ts`): the total is the series' primary book count (Hardcover's main-line count) minus the user's excluded main-line books, and the read count is the distinct main-line books the user has Finished in either version, not excluded. **A book finished in both versions counts once**, and removing the print entry keeps the audio entry.
- **Half positions are not main-line** (ruling, 2026-11-27; owner may overrule): a book at a fractional position, such as 2.5, is a novella or interlude, and does not count toward a series' progress.
- **In a book's panel** (and its Home spotlight card), a series shows as `{series name} · {read} of {total} read`, such as "The Example Cycle · 3 of 7 read"; a series with an unknown or zero total shows just its name (ruling, 2026-11-27; owner may overrule). A book that is only queued has no series progress or Progress control in its panel, because the series data comes from the series groups (ruling, 2026-12-01; owner may overrule). A book's position inside a series reads `#{position}`. On My library a book is one tile whatever its versions, and an audiobook's **narrator** shows in its own section of the panel as "Narrated by …" (ruling, 2026-12-01; owner may overrule).
- A book listed in two series uses the featured one; with none featured, the one with the lowest id.
- **On Home**, a print book adds its pages to the Up next time (`1,240 pages to read`) and never counts as being without a time; an audio entry adds its minutes. Audio titles end ` · Audiobook`.

## Type tabs

Owner said, 2026-11-28; the order and the hidden Other tab, owner said, 2026-12-01.

- Home, My library and a public profile start with a row of **type tabs**: `All (n)`, `Movies (n)`, `TV (n)`, `Games (n)`, `Books (n)`, then `Other (n)`, each with its entry count. **All comes first.** On Home and My library the Other tab appears only while the user has Other entries; a public profile keeps showing it. They are links (`?type=movie`, `game`, `show`, `book`, `other`), the current one has `aria-current="page"`, and everything works without JavaScript (`src/components/type-tabs.tsx`, `src/lib/library/type-filter.ts`).
- A tab shows that type only. A type with nothing at all says "Nothing here yet." with a link to Search. An unknown `type` value reads as All. A queued season and a series row belong to TV and Books, and an own entry belongs to the type the user gave it.
- Counts are entries: a movie, game, own entry or season counts 1, and a series counts its books. All is their sum.

## My library

Owner said, 2026-12-01, except where marked as a ruling.

- **A poster grid per tab** (`src/app/library/page.tsx`, `src/components/poster-tile.tsx`): one tile per item, from `libraryTiles` (`src/lib/library/tiles.ts`). A show is **one tile** with its seasons listed in the panel, and a book is one tile for its print and audio entries. A tile's status is the most active of its entries (In progress, then Paused, Up next, Finished, Dropped).
- **Order:** In progress tiles first, then the rest, each alphabetical by title. In progress tiles get a 2px ring and the words "In progress", so status is never colour alone; every other tile has a status chip. There is no status filter.
- **Three columns on a phone** (about 3 at 390px), more from `sm` (ruling, 2026-12-01; owner may overrule).
- **A tile opens the item's panel** (see The item panel). The tile's accessible name is its own text (title, caption such as "2 seasons" or "Audiobook", status) with no separate label, so what is read matches what is shown.
- The Up next queues and Show boxes are not here (see Up next), and neither are inline forms. The Show boxes hide nothing on My library.
- Empty states read "Nothing here yet." with a link to Search.

## The item panel

Owner said, 2026-12-01, except where marked as a ruling. `/library/item/{itemId}` (`src/app/library/item/[itemId]/`, `src/lib/library/panel.ts`).

- **One panel per item**: a movie, game, book (print and audio inside), show (its seasons inside) or own entry. With JavaScript, an in-app link opens it as a **dialog** over the page (full screen on phones); on a reload, a shared URL or before the page hydrates it is a full page. Esc or the close button closes the dialog and focus returns to the tile that opened it.
- **Contents:** cover, title, type; started date (with "N days in" while the entry is In progress or Paused, just the date once Finished or Dropped; ruling, 2026-12-01), progress for a show or series, length, play count, score and genre chips; the item's **synopsis** under the title for a movie, game or show (none for a book, an own entry or a purged item; see `sharing-and-spoilers.md`); **Where to watch in {country}** for a movie or show (below); a row of status buttons per entry (per season for a show, per version for a book), and for each tracked season its episode count, air year and time to finish, plus its synopsis only as `sharing-and-spoilers.md` allows (INV-004); the note; Add to list; Retag for own entries; Remove; and the Credits link (INV-007).
- **Where to watch** (owner said, 2026-12-03; `src/lib/watch/availability.ts`, `src/lib/library/item-extras.ts`): a block "Where to watch in {country}", with a "change" link to Settings beside the country name (GB until the user picks one), and Stream (flatrate, free and ads), Rent and Buy rows of logos with names. The user's own services come first and read "Yours" in text. It links to the region's TMDB watch page and reads "Streaming data from JustWatch". With nothing for the country it says "Not available to stream in {country}"; with no data at all (purged, or not yet refreshed) the block is left out (tests: "panel shows the movie synopsis and where to watch in United Kingdom, with JustWatch credit" and "an item imported before this change has no synopsis or where-to-watch, and one only elsewhere says it's not available" in `e2e/watch-and-seasons.spec.ts`). Public profiles never show it. A show's providers are those of the show, not its seasons.
- **Settings, Streaming services** (`src/app/settings/page.tsx`, `setWatchServices` in `src/app/settings/actions.ts`): a country select and a checkbox per service offered in that country, in TMDB's order. Saving a new country re-lists the services, and any not offered there are dropped. The region and ids are checked against the catalogue before saving; with the catalogue unreachable nothing is saved and the section says so, and its errors never show in the username section (`src/app/settings/errors.ts`, `errors.test.ts`).
- **Status buttons** are plain forms, one per other status: `Start`, `Pause`, `Finish`, `Drop` and `Back to Up next`, plus `Watched again` (and its siblings) on a Finished entry. They replace the old status select.
- **Remove asks first:** "Remove {title} from your library? Its note, play count and list places go too." with `Remove` and `Cancel`. It works without hydration. After a Remove the user lands on `/library?type=…` for that item's type, and a dialog closes (ruling, 2026-12-01; owner may overrule).
- **Access:** you must be signed in, and the panel reads only your own entries for the item. An item you don't track, another user's manual item or a malformed id is a 404 with none of its data (INV-001, INV-002). It never reads anyone else's note.

## Own entries (retag)

Owner said, 2026-12-01. These were all "Other" before; they now take a real type.

- **Add your own** asks for a **Type**: Movie, TV, Game, Book or Other (default Other). The entry then behaves as any entry of that type: its queue, tab and tile. A YouTube series tagged TV shows under TV; an own Book is a print entry. It has no image, score or genres, so it does not feed recommendations.
- **Retag** (own entries only, from the panel's Type select) changes the type of the item and its entry together, and keeps the status, play count, note, dates and list places (INV-003, INV-008). An Up next entry moves to the bottom of the new type's queue, so it always has a position (INV-010); saving the type it already has changes nothing and keeps its place. Another user cannot retag it (INV-001).
- An own TV entry queues in the TV queue after the seasons already there.
- **A YouTube video** is an own TV entry, one per video, added from a pasted link or a synced playlist (owner said, 2026-12-03; details in `metadata.md`, YouTube). Its length note reads `42 min · Channel`, its image is the video's thumbnail, and its panel links to the video ("Watch on YouTube"). A video the user removes is never added back by a sync.

## Other

Owner said, 2026-11-28, except where marked as a ruling.

- **Other** is the fifth media type, the fallback type for own entries that fit no other (see Own entries above). Its tab appears only while you have Other entries (owner said, 2026-12-01). Own entries are added from **Add your own** on Search (a title of 1 to 200 characters and an optional length note of up to 100; a longer or empty title is refused with `Give it a title of up to 200 characters.` and the search is kept). The entry goes to the bottom of its type's queue.
- An own entry reads `{type} · {length_note}`, or just the type (`Other · 3 h` for an Other entry). There is no image link (ruling Q0-a: loading an arbitrary host would send every viewer's IP to it, INV-006; owner may overrule), except a YouTube video's thumbnail, built from its video id on YouTube's own host (ruling, 2026-12-03), no score and no time to finish, so the Up next time counts it as "without a time". Markup and emoji in a title render as text.
- An own entry is a **manual item** (`items.provider = 'manual'`, `owner_id` the user). It is never searched, refreshed or purged. Removing the entry deletes the item, whatever its type (before 2026-12-03 only an Other entry's item was deleted, which left a typed own entry's item behind). Its title is visible only to its owner, or to anyone while the owner's library is public (INV-002).
- Play counts work as for any item: a Finished Other entry offers `Done again` and then reads `Done 2 times`.

## Play counts

Owner said, 2026-11-26, and ruling Q0-b, 2026-11-28 (owner may overrule).

- `play_count` counts **extra plays**, starting at 0, because Finished already means one play. Once it is 1 or more the row says `{verb} {play_count + 1} times`: `Watched 2 times`, `Played 3 times`, `Read 2 times` (print), `Listened 2 times` (audio) or `Done 2 times` (Other).
- A Finished entry has an **again** button: `Watched again` (movie, show season), `Played again` (game), `Read again` (print) or `Listened again` (audio), `Done again` (Other). It adds one to the same entry, never a second entry (INV-008). The button sends the count it saw, so a double-click or a stale page adds only one. It shows on Finished rows only, not in the Up next queues.
- For shows it is per season; a series' books each have their own count.

## Progress exclusions

Owner said, 2026-11-26 (the rule), 2026-11-28 (the screen); now in the panel, 2026-12-01.

- A show's panel and a series' panel carry a **Progress** disclosure (a native `<details>`): a checkbox for each season (numbered 1 or more) or main-line book, ticked when it counts, and a **Save** button. Saving makes the user's exclusions exactly the unticked ones, so a repeat save changes nothing and a season never added can still be excluded.
- Only whole-number books are listed for a series, because progress ignores exclusions on half positions and unpositioned books (ruling, owner may overrule). Specials never get a checkbox. A show with only queued seasons shows no progress at all (not "0 of 0").
- A public profile's progress ignores the owner's exclusions (it counts every season and main-line book), so it can read differently from the owner's own panel (ruling; owner may overrule).

## Lists and notes

Each entry, queued ones included, can be added to a **list** from an **Add to list** select in the item's panel (it offers only the lists the entry isn't on, and an "On {lists}" line shows where it is), and has a **Note** for a private note of up to 2,000 characters. Lists are described in `sharing-and-spoilers.md`.

## Dates

- `finished_at` is set when an entry moves into Finished and cleared when it leaves, so finishing again after a rewatch stamps a newer time (owner said, 2026-11-27).
- `started_at` is set by the database (like `finished_at`, never by a client) when an entry moves into In progress from any other status, so starting again after a pause stamps a newer time. It is kept through Paused, Finished and Dropped and cleared when the entry goes back to Up next (owner said, 2026-12-01). There is **no backfill**: entries already In progress when it shipped show no started date, and nothing guesses one (ruling, 2026-12-01; owner may overrule).

## Unconfirmed

- **Transitions**: probably any status can move to any other. Is there anything that should be blocked, for example Up next straight to Finished? Owner to confirm.
- **Dates**: whether an added time is kept, and whether any date can be edited, is still open. Owner to confirm.
