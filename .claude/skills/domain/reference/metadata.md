Last reviewed: 2026-12-03

Sources: owner interview, 2026-11-26 (Lewis); API research, 2026-11-26: TMDB API Terms of Use (themoviedb.org/api-terms-of-use) and FAQ (developer.themoviedb.org/docs/faq); IGDB API docs (api-docs.igdb.com) and partnership page (igdb.com/api); Letterboxd API page (letterboxd.com/api-beta); community reports on HowLongToBeat wrappers; owner follow-up, 2026-11-26 (review scores); owner on books, 2026-11-26; Open Library proposal from research, not yet checked against its docs; owner on the book provider (Open Library if it is the best free source, after a comparison), 2026-11-26; owner set up the TMDB and IGDB credentials, 2026-11-26; provider clients, import and refresh built, 2026-11-26 (`src/lib/providers/`, `src/lib/catalogue/`); the branch's final review, 2026-11-26 (Before public signups); books source comparison, 2026-11-27 (Hardcover, Open Library and Google Books docs and terms); Hardcover client built, 2026-11-27 (`src/lib/providers/hardcover.ts`); genres and recommendations built and the Hardcover by-genre probe done against its docs repo (`hardcoverapp/hardcover-docs`: `Searching.mdx`, `schema.graphql`), 2026-11-28 (`src/lib/recommendations/`, `supabase/migrations/20261128120000_genres.sql`). Owner said, 2026-12-01: Home's Recommended is built from the library, In progress included. Owner said, 2026-12-03: YouTube videos as own TV entries, from a pasted link or a synced playlist, with a YouTube Data API key (`src/lib/providers/youtube.ts`, `src/lib/youtube/`). Where to watch, new seasons and synopses, 2026-12-03 (owner said, 2026-12-03; `supabase/migrations/20261203140000_watch_and_synopses.sql`, `src/lib/watch/`, `src/lib/library/new-seasons.ts`, `src/lib/library/item-extras.ts`, `src/lib/library/panel.ts`, `src/app/dashboard/new-seasons.tsx`, `e2e/watch-and-seasons.spec.ts`). TMDB's watch-provider data is supplied by JustWatch, whose credit TMDB's terms require (design, 2026-12-03).

# Metadata: where item data comes from

The owner asked for useful item info when items are pulled in: time to finish for movies and TV, and estimated story and 100% hours for games (owner said, 2026-11-26). TMDB, IGDB and Hardcover are the confirmed providers: the owner set up credentials for TMDB and IGDB (owner said, 2026-11-26), and Hardcover was chosen for books after a comparison (2026-11-27, see Books). The clients, the import and the refresh are built (`src/lib/providers/`, `src/lib/catalogue/`).

## Providers (confirmed)

| Media type | Provider | What we take | Why |
|---|---|---|---|
| Movie | TMDB | title, poster, release date, runtime (time to finish), genres, review score, overview (synopsis), where to watch (`watch/providers`) | The common choice for film and TV apps. Letterboxd points developers to TMDB for film data. |
| Show | TMDB | title, poster, seasons, episode runtimes (summed per season for time to finish), genres, review score, overview, each season's overview, where to watch | Has season and episode detail, so a per-season time can be derived. |
| Game | IGDB (Twitch) | title, cover, platforms, release date, genres (the `genres` field, never `themes`), `summary` as the synopsis (never `storyline`, which often spoils), time to beat (`hastily`, `normally`, `completely`, `count`), review scores | The common game database. Its official `game_time_to_beats` endpoint gives story and 100% estimates. |
| Book | Hardcover (GraphQL) | title, cover, release date, page count, series and position, audiobook length and narrators, genres (the first five distinct `Genre` tags of `cached_tags`), review score | The only free source with structured series and audiobook data, and its terms allow our use (see Books). |
| Other | none (provider `manual`) | what the user typed: a title and an optional length note | There is no source. Nothing is sent to a provider, refreshed or purged (owner said, 2026-11-28). |
| A YouTube video (an own TV entry) | YouTube Data API v3, with an API key | title, channel and length (as the length note), and the video id (`image_ref`), from which the thumbnail and the "Watch on YouTube" link are built | The owner watches YouTube as TV (owner said, 2026-12-03). Read once when added; never refreshed or purged, like any own entry. |

## YouTube

Owner said, 2026-12-03, except where marked.

- **Watch Later can't be read.** YouTube's API has returned Watch Later (`WL`) and History (`HL`) empty since 2016, even to the signed-in owner, so upnext syncs a playlist of the user's own instead. Liked videos (`LL`, `LM`) are refused the same way.
- **Public or unlisted playlists only**, read with the server's API key. A private playlist would need the user's Google sign-in (OAuth, `youtube.readonly`), which upnext doesn't do.
- **Two ways in:** a YouTube video link pasted as the title in **Add your own** adds that video as TV, whatever type is picked; a playlist link saved in **Settings** adds the playlist's videos, in playlist order, to the bottom of TV Up next.
- **When it syncs:** on saving the playlist, on **Sync now**, and on opening Home at most once an hour. It runs as the signed-in user, through their own client; no background job syncs anyone's playlist (owner chose this over a daily job, 2026-12-03, so nothing but the user writes their library, INV-001).
- **Removed stays removed.** Every video a sync or a pasted link has added is recorded (`youtube_synced_videos`), and a sync never adds a recorded video again, even after the entry is removed. Pasting the link again is the user's own choice, so it does add it back.
- **Leaving the playlist changes nothing in upnext** (INV-003). Stopping syncing forgets the playlist and keeps the videos.
- **What YouTube is sent:** a playlist id or video ids, and the key in the `X-goog-api-key` header, never in a URL (INV-005, INV-006).
- **A sync reads up to 1,000 videos** of the playlist (20 pages of 50, 1 quota unit each) and **adds at most 200** of the new ones; the rest come in the next syncs. A playlist past 1,000 videos never shows its later ones. Ruling, 2026-12-03; owner may overrule.
- **Saving a playlist YouTube can't read** (404, or 403 on a save) puts back the playlist saved before, or none, so a mistyped link never loses a working one.
- **Thumbnails load from `i.ytimg.com`** in the viewer's browser, as TMDB, IGDB and Hardcover covers load from their CDNs. This narrows ruling Q0-a (no image for own entries) to "no image from an arbitrary host": the URL is built from a checked 11-character video id on YouTube's fixed host. Ruling, 2026-12-03; owner may overrule.

## Synopses and where to watch

Owner said, 2026-12-03, except where marked as a ruling.

- **Synopses:** `items.overview` is TMDB's `overview` for a movie or show and IGDB's `summary` for a game. **IGDB `storyline` is never requested**, because it often spoils (`src/lib/providers/igdb.ts`, test "summary is read, storyline never" in `src/lib/providers/igdb.test.ts`). `seasons.overview` is TMDB's season `overview`, read from the season request the import already makes. Books never get a synopsis (Hardcover's terms bar reading `description`, see Books). Text is trimmed and cut at 2,000 characters; blank is null (`cleanOverview`, test "an overview over 2000 characters is cut; blank is null" in `src/lib/providers/tmdb.test.ts`). A failed season request keeps the stored season overview (test "import stores overviews and providers; a failed season request keeps the stored season overview" in `supabase/tests/import-and-refresh.test.ts`). Who sees which synopsis, and when, is in `sharing-and-spoilers.md`.
- **Where to watch:** the movie or show details request carries `append_to_response=watch/providers` (no extra request), and `items.watch_providers` keeps, per region, `{ link, flatrate, free, ads, rent, buy }` as provider ids only (`trimWatchProviders`, `src/lib/providers/tmdb.ts`). The details request is not given a region, so TMDB never learns the user's country (INV-006). A region with a link but no providers is dropped (ruling, 2026-12-03; owner may overrule). Games and books have none.
- **The service catalogue:** `getWatchCatalogue()` (`src/lib/watch/catalogue.ts`) reads TMDB's `/watch/providers/movie` and `/watch/providers/tv` with no parameters and merges them by id into `{ id, name, logoPath, priorities }`, where `priorities` is TMDB's display order per region. It takes no arguments and is cached for days, so nothing about a user reaches TMDB or keys a cache entry (INV-006; test "INV-006: the watch provider catalogue request has no parameters, so no watch_region" in `src/lib/providers/privacy.test.ts`). A failure returns null and is cached for seconds (`src/lib/watch/catalogue.test.ts`).
- **Countries:** the country list is every region that has a priority in that catalogue, named by `Intl.DisplayNames` (`regionsOf`, `src/lib/watch/availability.ts`). There is no `/watch/providers/regions` request (ruling, 2026-12-03; owner may overrule).
- **A user's country and services** (`user_watch_services`) are owner-only; the default country is **GB**, with a "change" link to Settings beside the country name in the panel (owner said, 2026-12-03). A saved service the current country doesn't offer never matches and is never marked Yours (test "a saved service not offered in the current region never matches and is never yours" in `src/lib/watch/availability.test.ts`).
- **The "On my services" filter** counts Stream (flatrate, free, ads) and **rent but not buy**, and a rent-only match gets a "Rent" chip (owner said, 2026-12-03; `matchOnServices`, tests in `src/lib/watch/availability.test.ts` and `queue-filter.test.ts`). Home intersects the saved services with the country's catalogue before filtering (`usableServices`; ruling, 2026-12-03; owner may overrule).
- **Attribution:** the panel reads "Streaming data from JustWatch" and links to the region's TMDB watch page; Credits carries a JustWatch line (tests: `src/app/credits/page.test.tsx`, "credits JustWatch"; `e2e/watch-and-seasons.spec.ts`, "Credits names JustWatch"). Required by TMDB's terms for this data (INV-007).

## Genres and recommendations

Owner said, 2026-11-28, except where marked as a ruling.

- **Genres** come from the provider on import and refresh (`items.genres`, default `[]`, never null) and are cleared by the 150-day purge with the other provider data (INV-007); the next refresh restores them. Existing items get genres as the refresh re-imports them, with no backfill.
- **Recommendations** appear under an **empty** search box as rows titled `{Genre} {films|TV|games|books} you might like`: up to 6 rows, the user's **pinned** genres first (pins are set on `/settings`), then each type's top two genres by the user's entry count (Dropped entries and Other left out; a show counts once however many seasons, a book once for print and audio), types taking turns. A type hidden by the Hide boxes gets no rows. Each row shows up to 10 results the user doesn't already have (for books, either version counts as owned) and hasn't dismissed, with the usual Add actions, drawn from a pool of up to 60 per (type, genre) so the row keeps filling as the user adds or dismisses (owner said, 2026-12-03). With no genres and no pins the page says `Add a few things and we'll suggest more like them.` A provider failure drops only its rows, with no notice, and search itself never waits for them. Home's **Recommended** section reuses the same rows, with the genres of the user's In progress items right after the pins, up to 2 rows on a type tab and 3 on All (owner said, 2026-12-01; `src/lib/recommendations/`).
- **Not interested** (owner said, 2026-12-03): every card in a recommendation row (on Search and Home) has an icon button, named `Not interested in {title}`. It hides that title from the user's rows for good, and the row flows (owner said, 2026-12-03): the card leaves at once, the rest slide along, and the next title in the pool arrives at the end. Under the row's title a line reads `{title} hidden` with an **Undo** (named `Undo hiding {title}`) for the latest one; Undo puts the card back in its place and the last tile drops off. Focus moves to the card that slid into the gap, so a keyboard user can keep going. It hides the title from **recommendations only**: a search by name still finds it, and plain search results have no such button. Dismissals (`dismissed_suggestions`: provider, type and the provider's id, never provider data) are private to their owner like pins, even in a public library, and never reach a provider: they are filtered after the shared cache (INV-006). There is no list of hidden titles to manage yet (owner said, 2026-12-03: Undo only).
- **By-genre queries:** TMDB `/discover/movie|tv` with `with_genres` sorted by popularity (adult titles off), pages 1 to 3 (20 a page), merged in order with each title once; IGDB `/games` filtered on one genre id and sorted by rating count, `limit 60`; Hardcover a `search` over the `genres` field sorted by `users_count`, `per_page: 60`. A failing page fails the whole genre. TMDB and IGDB genre ids are looked up from each provider's own genre list, so only an id the provider gave is sent.
- **The Hardcover probe (2026-11-28):** Hardcover's docs site refuses automated fetches, so the docs' source repo was read instead. A by-genre query **does exist within the terms**: the book search index documents a `genres` field ("top 5 genres") and the `fields`, `weights`, `typos` and `sort` options, and `sort` accepts any documented field including `users_count`. The guide says search supports no filter besides `query`, so the undocumented `filter_by` is not used. The data is aggregate and `users_count` is only a sort key, never shown, so the terms hold. It is one top-level field and takes the search path (the 3 s queue cap). **`books.cached_tags` is a `jsonb` column whose shape is not documented**; the client reads `cached_tags.Genre[].tag` and maps any other shape to no genres without an error. A genre-list query for books is undocumented too, so the book genres offered for pinning are the ones on the user's own books. Neither was tried against the live API, by rule: if Hardcover rejects the search options, book rows simply stay absent (logged as a failed Hardcover request).
- **Caching (INV-006):** a successful by-genre result is cached for 12 hours (`use cache`, expiring after 24), keyed on the media type and the genre only, never the user; a failure is cached for seconds so an outage never sticks; the TMDB and IGDB genre lists are cached for days. This stays within TMDB's 6-month limit (INV-007).
- **Pins** (`user_genre_pins`, per type, genre text of 1 to 60 characters, never for Other) are the user's own and private.

## Books

Hardcover is the book provider (owner said, 2026-11-27, after the comparison below). The client is `src/lib/providers/hardcover.ts`; its rules are in the `tech-reference` skill. Series and audiobooks are described in `library-and-status.md`.

**Source comparison** (2026-11-27):

| | Hardcover | Open Library | Google Books |
|---|---|---|---|
| Series | Structured (position, featured flag, primary book count, completed) | None documented | None documented |
| Audiobooks | Structured (format, length, narrators) | Free-text format only | None |
| Ratings | Average and count; allowed if labelled as Hardcover's | Work-level, fields not documented | Average and count |
| Terms | Aggregate data allowed with a Hardcover label; no user-owned data on public sites; no copyright claimed over the data | Not meant as a backend for third-party services | Bans permanent copies, which conflicts with the catalogue import |
| Limits | Free plan: 5,000 a day, 60 a minute, app-wide for one token | 1 request a second | Not published |

Hardcover is the only source with structured series and audiobook data, and its terms allow our use. Open Library's terms rule it out as an app backend and it has no series or audio data. Google's terms conflict with storing a catalogue.

- **What we take:** title, cover, release date, page count, series and position, audiobook length and narrators, and the aggregate rating with its count. **We never read a book's `description` (so books have no synopsis), nor any user-owned Hardcover field** (reviews, lists, users' libraries, individual ratings): the terms bar user-owned data on public sites (INV-004).
- **Covers:** the full cover URL is stored in `items.image_ref` and served from `assets.hardcover.app`. Covers are user-uploaded on Hardcover.
- **Time to finish:** a print book shows its page count (`320 pages`, `1 page`) and an audio entry its length (`audio_minutes`, rounded from seconds). Narrators read `Narrated by A, B`. A book with neither is unknown, never 0.
- **Rating label (mandatory):** Hardcover's terms allow aggregate ratings only when they are mentioned as Hardcover data, so a book's score always shows as `Hardcover rating 4.2/5 (1,234)`: the stored 0-100 score divided by 20 to one decimal, then the count. With no count it is `Hardcover rating 4.2/5`; with no score, `No score`.
- **Credit:** the Credits page carries `Book data from Hardcover`, linking to hardcover.app.
- **Limits:** one top-level GraphQL field per request, and requests at least 1 second apart. The client's limiter is in memory and server-wide, so every search waits its turn whenever Books isn't hidden. Hardcover's own limits are app-wide for one token.
- **Failure:** if Hardcover is down or slow, search still shows the TMDB and IGDB results, with `Couldn't reach Hardcover right now.`

**Launch items for Hardcover** (before any public launch; its API is beta):

- **A DMCA takedown policy:** Hardcover's covers are user-uploaded, so a public site needs one.
- **The commercial or public-good tier:** one token means app-wide limits of 5,000 a day and 60 a minute. That is fine while imports are cached in the catalogue and search is debounced, but a public launch needs the commercial plan (still "being built") or a public-good increase, asked for by email.
- **Token resets:** Hardcover "may reset tokens without notice". If book search starts failing everywhere, check the token first.

## Review scores

The owner wants review info pulled in from the providers, and upnext has no user ratings of its own (owner said, 2026-11-26). Each item stores **one normalised score from 0 to 100** (`items.score`, `numeric(5,2)`) with the number of votes behind it (`items.score_count`). The fields were checked against the provider code when the clients were built.

| Provider | Fields read | Normalised to |
|---|---|---|
| TMDB (movie, show) | `vote_average` (out of 10), `vote_count` | `vote_average × 10`, rounded to 2 decimals, with `vote_count` |
| IGDB (game) | `total_rating` (out of 100, users and critics together), `total_rating_count` | `total_rating` as it is, with `total_rating_count` |
| Hardcover (book) | `rating` (out of 5), `ratings_count` | `rating × 20`, rounded to 2 decimals, with `ratings_count` |

- A score with no votes, or out of range, is **null, never 0**. The library page shows "No score". When the score exists but its count doesn't, it shows the score alone, with no vote count (owner said, 2026-11-26).
- For games the combined `total_rating` is used, not the critics' `aggregated_rating` alone (ruling, owner may overrule). Confirm before the library UI hardens.
- Show the vote count beside the score (`src/lib/format/score.ts`). A book's score is always shown with the Hardcover label (see Books).

## Storage and limits

- **Cache limit:** TMDB content must not be cached longer than 6 months (INV-007). The refresh job re-imports items not refreshed for 7 days. Provider data not refreshed for **150 days** is purged: `items` keeps its title and each season keeps its number, and the poster, dates, runtimes, scores and time to beat are set to null (owner said, 2026-11-26). Since 2026-12-03 the purge also nulls `items.overview`, `items.watch_providers` and `seasons.overview` (test: "provider data older than 150 days is purged, user data kept" in `supabase/tests/import-and-refresh.test.ts`). For books the purge also nulls `page_count`, `audio_minutes`, `narrators` and `has_audiobook`, and keeps the title and the series link (`series_id`, `series_position`, `series_position_label`) (ruling, 2026-11-27; owner may overrule). The next successful refresh restores them. The purge is keyed on `refreshed_at` (the last success), not on the last attempt.
- **Titles past 6 months:** the purge keeps the item title and season numbers (ruling, owner may overrule). **Open question for the owner:** check TMDB's terms on keeping titles past 6 months before any public launch.
- **Untracked items:** catalogue items nobody tracks are deleted 30 days after import (owner said, 2026-11-26), so the catalogue only holds what someone uses.
- **Logo and notice:** the TMDB logo and the Terms of Use notice ("This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.") appear on the Credits page (INV-007), with a JustWatch line for the streaming data.
- **IGDB limits:** 4 requests per second and 8 open at once. The client starts at most 4 requests a second. It doesn't cap open requests, but one import has at most 2 in flight.
- **Null, not zero:** an unknown provider value is stored as null and shown as "unknown", never 0. This covers runtimes, scores, dates and time to beat.
- **Failed sub-requests:** a failed season request leaves only that season's runtime unknown, and a failed IGDB time-to-beat request leaves only the time to beat unknown. Neither fails the import, and a value already stored is kept (owner said, 2026-11-26).
- **Specials:** TMDB season 0 ("Specials") is imported and listed in the season picker as "Specials". It is left out of progress counts, which count seasons numbered 1 or more (ruling, owner may overrule).
- **Season picker:** it uses one summary TMDB request and stores nothing, and shows no synopsis (INV-004). Only the import writes the catalogue.
- **Provider failures** are logged server-side with the provider name and HTTP status only, never query text or user data (INV-006). A refresh logs a failed item by its catalogue id and the error's code or name only.
- **Provider storage under the Twitch agreement is still unconfirmed:** the Twitch Developer Service Agreement's terms on storing IGDB data have not been read.

## Before going commercial

A checklist, asked for by the owner (owner said, 2026-11-26). upnext is personal and non-commercial for now, and INV-007 links here.

- **TMDB:** its licence "does not permit any commercial use". A project counts as commercial if "the primary purpose is to create revenue for the benefit of the owner" (TMDB FAQ). Before any paid tier, ads or other monetisation, contact TMDB for a commercial agreement, which may cost money.
- **IGDB:** free only for non-commercial use under the Twitch Developer Service Agreement. Monetised use goes through an IGDB partnership (partner@igdb.com).
- **If access ever ends:** TMDB content must be purged, cached copies included.
- **Hardcover:** see the launch items under Books (a DMCA policy and the commercial or public-good tier).
- **Recheck every provider's current terms at that point.**

## Before public signups

Release checks for the day signups open to people other than the owner, from the branch's final review (final review, 2026-11-26).

- **Cap imports per user:** add a per-user import cap or rate limit before signups open. Any signed-in account can import items, and every imported item joins the global refresh queue, so one account could flood it and push everyone else's items past the 150-day purge (final review, 2026-11-26).
- **Confirm or undo Remove:** notes and play counts now exist (2026-11-28), so Remove needs a confirmation or an undo before signups open. Deleting an entry cascades to its notes, so one stray click would lose them for good (INV-003) (final review, 2026-11-26).

## Rules of thumb

- **Provider data is not user data.** A refresh may update item fields. It must never touch a library entry's user fields (`invariants.md`).
- **Time to beat is sparse.** A community check found about 9,600 IGDB time-to-beat rows against about 320,000 games, some resting on very few submissions. Show "unknown" rather than 0, and consider showing the `count`.
- **HowLongToBeat has no official API.** The wrappers scrape the site and have broken under anti-bot measures. Don't depend on it.
- **Attribution is required.** Streaming data needs a JustWatch credit next to TMDB's. TMDB requires its logo and the Terms of Use notice in an About or Credits section (the FAQ has a shorter variant: "This product uses the TMDB API but is not endorsed or certified by TMDB."). IGDB asks for user-facing attribution to IGDB.com.
- **Commercial use needs agreements.** TMDB's standard licence excludes commercial use, which needs a written agreement and may cost money. IGDB is free for non-commercial use, and monetised products go through an IGDB partnership. Recheck both before charging money or showing ads (INV-007, and the checklist above).
- **Personal use for now.** upnext is built first for the owner's personal, non-commercial use. A commercial version gets explored only after the first build (owner said, 2026-11-26).

## Unconfirmed

- Whether the Twitch Developer Service Agreement allows storing IGDB data in the catalogue.
- Whether keeping item titles past TMDB's 6-month limit is allowed (see Storage and limits).
- Whether users can override provider fields, for example a custom time to beat.
- How long the YouTube API Services terms let upnext keep a video's title, channel and length without reading them again (they are reported to limit storing API data without a refresh to about 30 days). upnext keeps them for as long as the entry exists. Check the current Developer Policies before public signups.
