import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SubmitButton } from "@/app/library/submit-button";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/current-user";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import { QUEUE_LABELS } from "@/lib/library/up-next-order";
import { knownGenres, REC_TYPES, type GenrePin, type RecType } from "@/lib/recommendations/genres";
import { getGenreEntries, getPins } from "@/lib/recommendations/library";
import { genreOptions } from "@/lib/recommendations/suggest";
import { createClient } from "@/lib/supabase/server";
import { regionsOf, servicesFor } from "@/lib/watch/availability";
import { getWatchCatalogue } from "@/lib/watch/catalogue";
import { getWatchSettings } from "@/lib/watch/settings";
import type { WatchProvider } from "@/lib/providers/types";
import { pinGenre, setLibraryPrivate, setUsername, setWatchServices, unpinGenre } from "./actions";
import { setYoutubePlaylist, syncYoutubeNow } from "./youtube-actions";

export const metadata: Metadata = { title: "Settings" };

const WATCH_DOWN = "Streaming services can't be loaded right now. Try again later.";

const ERRORS: Record<string, string> = {
  username: "Use 3 to 30 lowercase letters, numbers or hyphens, starting and ending with a letter or number.",
  "username-taken": "That username is taken. Try another.",
  "watch-region": "Pick a country from the list.",
  "watch-down": WATCH_DOWN,
};

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <main className="mx-auto w-full max-w-4xl min-w-0 flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      {/* Reads the session, so it renders at request time. */}
      <Suspense>
        <Settings searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// Each setting is a section of its own, so another (the privacy switch) drops in beside it.
async function Settings({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const error = ERRORS[[params.error].flat()[0] ?? ""] ?? null;
  const youtubeNotice = youtubeMessage([params.youtube].flat()[0], [params.added].flat()[0]);
  const supabase = await createClient();
  const [entries, pins, profile, playlist, watch, catalogue] = await Promise.all([
    getGenreEntries(supabase, user.id),
    getPins(supabase, user.id),
    supabase.from("profiles").select("library_private").eq("id", user.id).single(),
    supabase.from("youtube_playlists").select("playlist_id").eq("user_id", user.id).maybeSingle(),
    getWatchSettings(supabase, user.id),
    getWatchCatalogue(),
  ]);
  if (profile.error) throw profile.error;
  if (playlist.error) throw playlist.error;
  const options = await Promise.all(REC_TYPES.map((type) => genreOptions(type, knownGenres(entries, type))));

  return (
    <div className="mt-6 flex flex-col gap-10">
      <Profile username={user.username} error={error} />
      <Privacy isPrivate={profile.data.library_private} />
      <WatchServices catalogue={catalogue} region={watch.region} serviceIds={watch.serviceIds} error={error} />
      <YouTube playlistId={playlist.data?.playlist_id ?? null} notice={youtubeNotice} />
      <GenrePins pins={pins} options={Object.fromEntries(REC_TYPES.map((t, i) => [t, options[i]])) as Record<RecType, string[]>} />
    </div>
  );
}

// The username names the public profile; the profiles update policy lets a user change their own.
function Profile({ username, error }: { username: string; error: string | null }) {
  return (
    <section aria-labelledby="profile" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="profile" className="text-xl font-semibold">
          Profile
        </h2>
        <p className="text-sm text-muted-foreground">
          Your username names your public profile:{" "}
          <Link href={`/u/${encodeURIComponent(username)}`} className="text-accent-text underline [overflow-wrap:anywhere]">
            /u/{username}
          </Link>
        </p>
      </div>
      <form action={setUsername} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm sm:max-w-sm">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            defaultValue={username}
            required
            autoComplete="off"
            aria-describedby={error ? "username-error" : undefined}
            aria-invalid={error ? true : undefined}
            className="h-11 w-full min-w-0 rounded-md border border-input bg-secondary px-3 text-foreground lg:h-10"
          />
        </div>
        <Button type="submit">
          Save<span className="sr-only"> username</span>
        </Button>
      </form>
      {error && (
        <p id="username-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

// INV-002: while it's on, nobody else sees the library, its lists or its own entries' titles.
function Privacy({ isPrivate }: { isPrivate: boolean }) {
  return (
    <section aria-labelledby="privacy" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="privacy" className="text-xl font-semibold">
          Privacy
        </h2>
        <p className="text-sm text-muted-foreground">
          Your library and your public lists can be seen by anyone, unless you keep them private. Notes are always private.
        </p>
      </div>
      <form action={setLibraryPrivate} className="flex flex-wrap items-center gap-4">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="private" defaultChecked={isPrivate} className="size-4" />
          Keep my library private
        </label>
        <Button type="submit">
          Save<span className="sr-only"> privacy</span>
        </Button>
      </form>
    </section>
  );
}

type Notice = { text: string; error: boolean };

/** The outcome of a YouTube action, from `?youtube=` (and `added` after a sync). */
function youtubeMessage(outcome: string | undefined, added: string | undefined): Notice | null {
  const ok = (text: string) => ({ text, error: false });
  const fail = (text: string) => ({ text, error: true });
  switch (outcome) {
    case "synced": {
      const n = Number(added);
      if (!Number.isInteger(n) || n < 0) return ok("Synced.");
      return ok(n === 0 ? "Synced. No new videos." : `Synced. Added ${n} ${n === 1 ? "video" : "videos"} to TV Up next.`);
    }
    case "removed":
      return ok("Stopped syncing. Videos already added stay in your library.");
    case "invalid":
      return fail("That isn't a YouTube playlist link. Copy it from the playlist's Share button.");
    case "watch-later":
      return fail(
        "YouTube doesn't let apps read Watch Later, Liked videos or History. Make a playlist of your own, public or unlisted, and paste its link.",
      );
    case "not-found":
      return fail("We couldn't find that playlist. Make sure it's public or unlisted, not private.");
    case "down":
      return fail("Couldn't reach YouTube right now. Try again in a minute.");
    default:
      return null;
  }
}

// Where to watch: the country and services that "On my services" and the panel use. Saved only to the user's own row.
function WatchServices({
  catalogue,
  region,
  serviceIds,
  error,
}: {
  catalogue: WatchProvider[] | null;
  region: string;
  serviceIds: number[];
  error: string | null;
}) {
  const watchError = error === ERRORS["watch-region"] || error === WATCH_DOWN ? error : null;
  const message = catalogue ? watchError : WATCH_DOWN;
  const regions = catalogue ? regionsOf(catalogue) : [];
  const services = catalogue ? servicesFor(catalogue, region) : [];
  return (
    <section aria-labelledby="watch-services" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="watch-services" className="text-xl font-semibold">
          Streaming services
        </h2>
        <p className="text-sm text-muted-foreground">
          Pick your country and the services you pay for. They are kept private and never sent to a provider.
        </p>
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {catalogue && (
        <form action={setWatchServices} className="flex flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-1 text-sm sm:max-w-sm">
            <label htmlFor="watch-region">Country</label>
            <select
              id="watch-region"
              name="region"
              defaultValue={region}
              className="h-11 w-full min-w-0 rounded-md border border-input bg-secondary px-3 text-foreground lg:h-10"
            >
              {regions.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="flex min-w-0 flex-col gap-1">
            <legend className="text-sm">Services in your saved country (save a new country first to see its services)</legend>
            <ul className="grid gap-x-4 sm:grid-cols-2">
              {services.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" name="service" value={p.id} defaultChecked={serviceIds.includes(p.id)} className="size-4" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <div>
            <SubmitButton variant="default">
              Save<span className="sr-only"> streaming services</span>
            </SubmitButton>
          </div>
        </form>
      )}
    </section>
  );
}

// The YouTube playlist whose videos become TV entries (owner said, 2026-12-03).
// Owner-only: the playlist id never appears on the public profile (INV-002).
function YouTube({ playlistId, notice }: { playlistId: string | null; notice: Notice | null }) {
  const link = playlistId ? `https://www.youtube.com/playlist?list=${playlistId}` : "";
  return (
    <section aria-labelledby="youtube" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="youtube" className="text-xl font-semibold">
          YouTube
        </h2>
        <p className="text-sm text-muted-foreground">
          New videos in your playlist are added to TV Up next when you save it, when you press Sync now, and when you open
          Home (at most once an hour). Use a public or unlisted playlist: YouTube doesn&apos;t let apps read Watch Later. A
          video you remove here isn&apos;t added again.
        </p>
      </div>
      {notice && (
        <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-destructive" : "text-sm"}>
          {notice.text}
        </p>
      )}
      <form action={setYoutubePlaylist} className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm sm:max-w-md">
          <label htmlFor="youtube-playlist">Playlist link</label>
          <input
            id="youtube-playlist"
            name="playlist"
            type="text"
            inputMode="url"
            defaultValue={link}
            required
            autoComplete="off"
            placeholder="https://www.youtube.com/playlist?list=…"
            className="h-11 w-full min-w-0 rounded-md border border-input bg-secondary px-3 text-foreground placeholder:text-muted-foreground lg:h-10"
          />
        </div>
        <SubmitButton variant="default">
          Save<span className="sr-only"> playlist</span>
        </SubmitButton>
      </form>
      {playlistId && (
        <div className="flex flex-wrap gap-2">
          <form action={syncYoutubeNow}>
            <SubmitButton variant="secondary">Sync now</SubmitButton>
          </form>
          <form action={setYoutubePlaylist}>
            <input type="hidden" name="playlist" value="" />
            <SubmitButton variant="secondary">Stop syncing</SubmitButton>
          </form>
        </div>
      )}
    </section>
  );
}

function GenrePins({ pins, options }: { pins: GenrePin[]; options: Record<RecType, string[]> }) {
  return (
    <section aria-labelledby="genre-pins" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="genre-pins" className="text-xl font-semibold">
          Genre pins
        </h2>
        <p className="text-sm text-muted-foreground">Pinned genres come first in the suggestions under an empty search.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {REC_TYPES.map((type) => (
          <TypePins
            key={type}
            type={type}
            pinned={pins.filter((p) => p.mediaType === type).map((p) => p.genre)}
            options={options[type]}
          />
        ))}
      </div>
    </section>
  );
}

function TypePins({ type, pinned, options }: { type: RecType; pinned: string[]; options: string[] }) {
  const headingId = `pins-${type}`;
  const selectId = `pin-${type}`;
  const offered = options.filter((g) => !pinned.includes(g));
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border px-4 py-4">
      <h3 id={headingId} className="font-medium">
        {QUEUE_LABELS[type]}
      </h3>
      {pinned.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {pinned.map((genre) => (
            <li key={genre} className="flex items-center justify-between gap-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">{genre}</span>
              <form action={unpinGenre}>
                <input type="hidden" name="mediaType" value={type} />
                <input type="hidden" name="genre" value={genre} />
                <Button type="submit" variant="secondary">
                  Remove<span className="sr-only"> {genre}</span>
                </Button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing pinned.</p>
      )}
      {offered.length > 0 ? (
        <form action={pinGenre} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="mediaType" value={type} />
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            <label htmlFor={selectId}>{TYPE_LABELS[type]} genre</label>
            <select
              id={selectId}
              name="genre"
              required
              className="h-11 w-full min-w-0 rounded-md border border-input bg-secondary px-3 text-foreground lg:h-10"
            >
              {offered.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit">Add</Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          {type === "book" && !pinned.length ? "Add a book to pick from its genres." : "No more genres to pin."}
        </p>
      )}
    </section>
  );
}
