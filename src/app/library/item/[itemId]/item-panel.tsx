import type { ComponentType, ReactNode } from "react";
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
import { itemPanel } from "@/lib/library/panel";
import { getMyLibrary } from "@/lib/library/queries";
import { getListMemberships, getMyLists } from "@/lib/lists";
import { createClient } from "@/lib/supabase/server";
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
 * `PanelLink`). No synopsis anywhere (INV-004).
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
  const [library, notes, [lists, memberships], providerId] = await Promise.all([
    getMyLibrary(supabase, user.id),
    getMyNotes(supabase, user.id),
    getMyLists(supabase, user.id).then(
      async (lists) => [lists, await getListMemberships(supabase, lists.map((l) => l.id))] as const,
    ),
    // The item's provider id, used below only for a catalogue show (the season
    // picker's TMDB id, which the panel data does not carry). Asked for every
    // item so it needn't wait for the library.
    supabase
      .from("items")
      .select("provider_id")
      .eq("id", itemId)
      .maybeSingle()
      .then(({ data }) => data?.provider_id ?? null),
  ]);
  const panel = itemPanel(library, itemId);
  if (!panel) notFound();
  const tmdbId = panel.mediaType === "show" && !panel.manual ? providerId : null;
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

function Stat({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
