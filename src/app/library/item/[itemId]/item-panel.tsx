import { Suspense, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Poster } from "@/components/poster";
import { StatusChip } from "@/components/status-chip";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { getCurrentUser } from "@/lib/auth/current-user";
import { playCountLine } from "@/lib/format/plays";
import { formatScore } from "@/lib/format/score";
import { startedLabel } from "@/lib/format/started";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import { getMyNotes } from "@/lib/library/notes";
import { getItemExtras } from "@/lib/library/item-extras";
import { itemPanel, REACHED_STATUSES, synopsisShown } from "@/lib/library/panel";
import { getMyLibrary } from "@/lib/library/queries";
import { getListMemberships, getMyLists } from "@/lib/lists";
import { createClient } from "@/lib/supabase/server";
import { providerRows, regionName, type ProviderChip } from "@/lib/watch/availability";
import { getWatchCatalogue } from "@/lib/watch/catalogue";
import { getWatchSettings } from "@/lib/watch/settings";
import { playAgain, setBookExclusions, setSeasonExclusions } from "../../actions";
import { CountControl, EntryExtras, PanelLink, RemoveConfirm, RetagForm, StatusActions } from "../../entry-forms";
import { muted } from "../../rows";
import { SubmitButton } from "../../submit-button";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Everything about one tracked item, for the signed-in user only (INV-001,
 * INV-002). Reads the session, so render it inside <Suspense>. `titleAs` lets a
 * dialog take the title as its own heading (an element, or a component such as
 * the dialog's title); `remove` is an entry id when the Remove confirmation is
 * open; `inDialog` says how its links back to itself navigate (see
 * `PanelLink`). A season synopsis shows only for a season the user has reached
 * (or the next one); otherwise it sits inside a closed `<details>` (INV-004).
 */
export async function ItemPanelView({
  itemId,
  remove,
  titleAs: Title = "h1",
  inDialog = false,
}: {
  itemId: string;
  remove: string | null;
  titleAs?: "h1" | "h2" | ComponentType<{ className?: string; children: ReactNode }>;
  inDialog?: boolean;
}) {
  if (!UUID.test(itemId)) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  // Side by side, not one after another: each is a round trip to the database.
  // The item's extras and provider id are asked for before the library says
  // what the item is, and used below only when it allows; nothing is shown
  // before the 404 check.
  const [library, notes, [lists, memberships], providerId, allExtras, watchSettings] = await Promise.all([
    getMyLibrary(supabase, user.id),
    getMyNotes(supabase, user.id),
    getMyLists(supabase, user.id).then(
      async (lists) => [lists, await getListMemberships(supabase, lists.map((l) => l.id))] as const,
    ),
    // The season picker's TMDB id, for a catalogue show (the panel data does not carry it).
    supabase
      .from("items")
      .select("provider_id")
      .eq("id", itemId)
      .maybeSingle()
      .then(({ data }) => data?.provider_id ?? null),
    getItemExtras(supabase, itemId),
    getWatchSettings(supabase, user.id),
  ]);
  const panel = itemPanel(library, itemId);
  if (!panel) notFound();
  const tmdbId = panel.mediaType === "show" && !panel.manual ? providerId : null;
  // Synopses and where to watch are for catalogue items only.
  const extras = panel.manual ? null : allExtras;
  const reached = panel.entries
    .filter((e) => e.seasonNumber !== null && REACHED_STATUSES.includes(e.status))
    .map((e) => e.seasonNumber!);
  const watchProviders =
    extras?.watchProviders && (panel.mediaType === "movie" || panel.mediaType === "show") ? extras.watchProviders : null;
  // After the session reads, so this is request time.
  const today = new Date().toISOString().slice(0, 10);
  const removing = panel.entries.find((e) => e.entryId === remove)?.entryId ?? null;
  const here = `/library/item/${panel.itemId}`;
  const score = formatScore(panel.score, panel.scoreCount, panel.providerName);
  const started = panel.entries.filter((e) => e.startedAt);
  // In the dialog the title is its h2, so each entry label is an h3; on the page they are h2s under the h1.
  const EntryHeading = inDialog ? "h3" : "h2";

  return (
    <article className="flex min-w-0 flex-col gap-6">
      <header className="flex min-w-0 items-start gap-4">
        <Poster url={panel.imageUrl} title={panel.title} size="lg" mediaType={panel.mediaType} />
        <div className="flex min-w-0 flex-col gap-2">
          <Title className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
            {panel.title}
          </Title>
          <p className={muted}>{TYPE_LABELS[panel.mediaType]}</p>
          {panel.watchUrl && (
            <a
              href={panel.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit text-sm text-accent-text underline underline-offset-4"
            >
              Watch on YouTube<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </header>

      {extras?.overview && <p className="text-sm [overflow-wrap:anywhere]">{extras.overview}</p>}

      {watchProviders && (
        // Its own boundary: the TMDB catalogue never holds up the rest of the panel.
        <Suspense fallback={null}>
          <WhereToWatchSection
            Heading={EntryHeading}
            watchProviders={watchProviders}
            region={watchSettings.region}
            serviceIds={watchSettings.serviceIds}
          />
        </Suspense>
      )}

      {/* The label already says "Started", so it stands as its own line, not a term and value. */}
      {started.length > 0 && (
        <div className="text-sm">
          {started.map((e) => (
            <p key={e.entryId}>
              {e.label && started.length > 1 ? `${e.label}: ` : ""}
              {startedLabel(e.startedAt!, today, e.status)}
            </p>
          ))}
        </div>
      )}

      <dl className="grid min-w-0 grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {panel.progress && (
          <Stat term="Progress">
            <Progress
              value={Math.round((panel.progress.done / panel.progress.total) * 100)}
              aria-label={panel.progress.label}
              className="mb-1 max-w-48"
            />
            {panel.seriesName ? `${panel.seriesName} · ${panel.progress.label}` : panel.progress.label}
          </Stat>
        )}
        {panel.seriesName && !panel.progress && <Stat term="Series">{panel.seriesName}</Stat>}
        {panel.length && <Stat term="Length">{panel.length}</Stat>}
        {panel.entries.some((e) => e.playCount >= 1) && (
          <Stat term="Played">
            {panel.entries.map((e) => {
              const line = playCountLine(panel.mediaType, e.version, e.playCount);
              return line ? (
                <span key={e.entryId} className="block">
                  {e.label ? `${e.label}: ` : ""}
                  {line}
                </span>
              ) : null;
            })}
          </Stat>
        )}
        {score && <Stat term="Score">{score}</Stat>}
        {panel.genres.length > 0 && (
          <Stat term="Genres">
            <span className="flex flex-wrap gap-1.5">
              {panel.genres.map((g) => (
                <Badge key={g} variant="secondary">
                  {g}
                </Badge>
              ))}
            </span>
          </Stat>
        )}
      </dl>

      {panel.entries.map((entry) => {
        const labelId = `entry-${entry.entryId}`;
        return (
          <section
            key={entry.entryId}
            aria-labelledby={entry.label ? labelId : undefined}
            aria-label={entry.label ? undefined : "Your entry"}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-border p-4"
          >
            {entry.label && (
              <EntryHeading id={labelId} className="text-lg font-semibold">
                {entry.label}
              </EntryHeading>
            )}
            {entry.details && <p className={muted}>{entry.details}</p>}
            {extras && entry.seasonNumber !== null && (
              <Synopsis text={extras.seasonOverviews.get(entry.seasonNumber)} shown={synopsisShown(entry.seasonNumber, reached)} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={entry.status} />
            </div>
            {entry.narrators && <p className={muted}>Narrated by {entry.narrators}</p>}
            {removing === entry.entryId ? (
              <RemoveConfirm
                entryId={entry.entryId}
                title={panel.title}
                mediaType={panel.mediaType}
                cancelHref={here}
                inDialog={inDialog}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <StatusActions entryId={entry.entryId} status={entry.status} />
                {entry.status === "finished" && (
                  <form action={playAgain}>
                    <input type="hidden" name="entryId" value={entry.entryId} />
                    <input type="hidden" name="expected" value={entry.playCount} />
                    <SubmitButton>{entry.again}</SubmitButton>
                  </form>
                )}
                <PanelLink href={`${here}?remove=${entry.entryId}`} inDialog={inDialog}>
                  Remove
                </PanelLink>
              </div>
            )}
            <EntryExtras
              entry={{
                entryId: entry.entryId,
                itemId: panel.itemId,
                status: entry.status,
                playCount: entry.playCount,
                again: entry.again,
                name: entry.label ? `${panel.title} · ${entry.label}` : panel.title,
              }}
              note={notes.get(entry.entryId) ?? ""}
              lists={lists}
              on={memberships.get(entry.entryId) ?? []}
            />
          </section>
        );
      })}

      {panel.mediaType === "show" && tmdbId && (
        <div>
          <Link href={`/search/show/${tmdbId}`} className={buttonVariants({ variant: "secondary" })}>
            Add seasons
          </Link>
        </div>
      )}

      {panel.counting && panel.counting.items.length > 0 && (
        <CountControl
          action={panel.counting.kind === "season" ? setSeasonExclusions : setBookExclusions}
          hidden={{ name: panel.counting.kind === "season" ? "showId" : "seriesId", value: panel.counting.ownerId }}
          noun={panel.counting.kind}
          className="mt-0"
          items={panel.counting.items}
        />
      )}

      {panel.manual && <RetagForm itemId={panel.itemId} mediaType={panel.mediaType} />}
    </article>
  );
}

/**
 * What the panel shows while it loads, so a tile's dialog opens at once. Its
 * title is for screen readers only, and also names the dialog until the real
 * one arrives. Nothing in it moves under reduced motion.
 */
export function ItemPanelSkeleton({
  titleAs: Title = "h1",
}: {
  titleAs?: "h1" | "h2" | ComponentType<{ className?: string; children: ReactNode }>;
}) {
  const bar = "rounded-md bg-muted motion-safe:animate-pulse";
  return (
    <div aria-busy="true" className="flex min-w-0 flex-col gap-6">
      <Title className="sr-only">Loading…</Title>
      <div aria-hidden="true" className="flex items-start gap-4">
        <div className={`h-[180px] w-[120px] shrink-0 ${bar}`} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
          <div className={`h-7 w-3/4 ${bar}`} />
          <div className={`h-4 w-20 ${bar}`} />
        </div>
      </div>
      <div aria-hidden="true" className={`h-28 w-full rounded-xl ${bar}`} />
    </div>
  );
}

/** A season's synopsis: plain text once reached, else folded away in a closed native details (INV-004). */
function Synopsis({ text, shown }: { text: string | undefined; shown: boolean }) {
  if (!text) return null;
  if (shown) return <p className="text-sm [overflow-wrap:anywhere]">{text}</p>;
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent-text underline underline-offset-4 lg:min-h-0">
        Synopsis hidden to avoid spoilers. Show it
      </summary>
      <p className="mt-2 [overflow-wrap:anywhere]">{text}</p>
    </details>
  );
}

const linkClass =
  "inline-flex min-h-11 w-fit items-center text-sm text-accent-text underline underline-offset-4 lg:min-h-0";

async function WhereToWatchSection({
  Heading,
  watchProviders,
  region,
  serviceIds,
}: {
  Heading: "h2" | "h3";
  watchProviders: NonNullable<Awaited<ReturnType<typeof getItemExtras>>>["watchProviders"];
  region: string;
  serviceIds: number[];
}) {
  const catalogue = await getWatchCatalogue();
  if (!catalogue) return null;
  const rows = providerRows(watchProviders, region, catalogue, serviceIds);
  if (!rows) return null;
  return <WhereToWatch Heading={Heading} country={regionName(region)} rows={rows} />;
}

function WhereToWatch({
  Heading,
  country,
  rows,
}: {
  Heading: "h2" | "h3";
  country: string;
  rows: { link: string | null; stream: ProviderChip[]; rent: ProviderChip[]; buy: ProviderChip[] };
}) {
  const groups = [
    { label: "Stream", chips: rows.stream },
    { label: "Rent", chips: rows.rent },
    { label: "Buy", chips: rows.buy },
  ].filter((g) => g.chips.length > 0);
  return (
    <section aria-labelledby="where-to-watch" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Heading id="where-to-watch" className="text-lg font-semibold">
          Where to watch in {country}
        </Heading>
        <Link href="/settings" className={linkClass}>
          change<span className="sr-only"> region and streaming services</span>
        </Link>
      </div>
      {groups.length === 0 ? (
        <p className={muted}>Not available to stream in {country}</p>
      ) : (
        <dl className="flex flex-col gap-2 text-sm">
          {groups.map((g) => (
            <div key={g.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <dt className="w-14 text-muted-foreground">{g.label}</dt>
              <dd>
                <ul className="flex flex-wrap gap-2">
                  {g.chips.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1">
                      {c.logoUrl && (
                        // eslint-disable-next-line @next/next/no-img-element -- tiny provider logo; decorative beside the visible name
                        <img src={c.logoUrl} alt="" width={24} height={24} className="size-6 rounded" />
                      )}
                      <span>{c.name}</span>
                      {c.yours && <span className="text-xs font-medium text-accent-text">Yours</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {rows.link?.startsWith("https://") && (
        <a href={rows.link} target="_blank" rel="noopener noreferrer" className={linkClass}>
          See all options on TMDB<span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      <p className={muted}>Streaming data from JustWatch</p>
    </section>
  );
}

function Stat({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
