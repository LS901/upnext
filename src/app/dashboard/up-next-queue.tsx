import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpToLine, type LucideIcon } from "lucide-react";
import { dragName } from "@/app/library/drag-name";
import { StatusChip } from "@/components/status-chip";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type LibraryView, type UpNextRow } from "@/lib/library/queries";
import { type TabType } from "@/lib/library/type-filter";
import { QUEUE_LABELS, QUEUE_TYPES, targetFor, type Direction, type QueueType } from "@/lib/library/up-next-order";
import { type ListSummary } from "@/lib/lists";
import { placeUpNext, playAgain, removeEntry, setBookExclusions, setSeasonExclusions, setStatus } from "@/app/library/actions";
import { QueueVisibility } from "@/app/library/queue-visibility";
import { muted, queuedRef, QueuedSummary, type EntryRef, type RowControls } from "@/app/library/rows";
import { SortableQueue } from "@/app/library/sortable-queue";
import { CountControl, EntryExtras } from "@/app/library/entry-forms";
import { StatusSelect } from "@/app/library/status-select";
import { SubmitButton } from "@/app/library/submit-button";

// Moved here from My library (which is now a poster grid); Home's All tab uses it.

// One queue per media type, each in the user's order (owner said, 2026-11-26),
// holding everything not started yet (owner said, 2026-11-27).
// On a type tab the Show boxes are gone and that type's queue always shows.
export function UpNext({
  upNext,
  hidden,
  only,
  controls,
}: {
  upNext: LibraryView["upNext"];
  hidden: QueueType[];
  only: TabType;
  controls: Owner;
}) {
  const counts = Object.fromEntries(QUEUE_TYPES.map((type) => [type, upNext[type].length])) as Record<QueueType, number>;
  return (
    <section aria-labelledby="up-next">
      <h2 id="up-next" className="text-2xl font-semibold tracking-tight">
        Up next
      </h2>
      {only === "all" && <QueueVisibility hidden={hidden} counts={counts} />}
      <div className="mt-4 flex flex-col gap-4">
        {QUEUE_TYPES.filter((type) => (only === "all" ? !hidden.includes(type) : type === only)).map((type) => (
          <Queue key={type} type={type} rows={upNext[type]} controls={controls} />
        ))}
      </div>
    </section>
  );
}

export function Queue({ type, rows, controls }: { type: QueueType; rows: UpNextRow[]; controls: Owner }) {
  const id = `queue-${type}`;
  const label = QUEUE_LABELS[type];
  const order = rows.map((r) => r.entryId);
  return (
    <section aria-labelledby={id}>
      <Card className="min-w-0 gap-3" size="sm">
        <h3 id={id} className="px-(--card-spacing) text-base font-semibold">
          {label}
        </h3>
        {rows.length ? (
          <SortableQueue
            label={`${label} up next`}
            items={rows.map((row) => ({
              entryId: row.entryId,
              title: dragName(row),
              row: <QueuedRow row={row} order={order} controls={controls} />,
            }))}
          />
        ) : (
          <p className={`px-(--card-spacing) ${muted}`}>Nothing up next.</p>
        )}
      </Card>
    </section>
  );
}

export function QueuedRow({ row, order, controls }: { row: UpNextRow; order: string[]; controls: Owner }) {
  const entry = queuedRef(row);
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
      <QueuedSummary row={row} />
      <div className="flex w-full flex-wrap items-center gap-2">
        <DetailsLink entry={entry} />
        <form action={setStatus}>
          <input type="hidden" name="entryId" value={row.entryId} />
          <input type="hidden" name="status" value="in_progress" />
          <SubmitButton variant="default">Start</SubmitButton>
        </form>
        <MoveButton entryId={row.entryId} order={order} direction="up" label="Move up" icon={ArrowUp} />
        <MoveButton entryId={row.entryId} order={order} direction="down" label="Move down" icon={ArrowDown} />
        <MoveButton entryId={row.entryId} order={order} direction="top" label="Move to top" icon={ArrowUpToLine} />
        <form action={setStatus}>
          <input type="hidden" name="entryId" value={row.entryId} />
          <StatusSelect status={row.status} />
        </form>
        <form action={removeEntry}>
          <input type="hidden" name="entryId" value={row.entryId} />
          <SubmitButton>Remove</SubmitButton>
        </form>
      </div>
      {controls.extras(entry)}
    </div>
  );
}

/**
 * Sends the exact place to move to (before which entry), worked out from the
 * order on this page, so a repeated click lands in the same place rather than
 * moving again. Disabled when the move would do nothing; it then targets the
 * entry itself, which moves nothing, in case it's sent before hydration.
 */
export function MoveButton(props: {
  entryId: string;
  order: string[];
  direction: Direction;
  label: string;
  icon: LucideIcon;
}) {
  const Icon = props.icon;
  const target = targetFor(props.order, props.entryId, props.direction);
  return (
    <form action={placeUpNext}>
      <input type="hidden" name="entryId" value={props.entryId} />
      <input type="hidden" name="beforeId" value={target ? (target.beforeId ?? "") : props.entryId} />
      <SubmitButton disabled={!target} size="icon" variant="ghost" label={props.label}>
        <Icon aria-hidden="true" />
      </SubmitButton>
    </form>
  );
}


/** Opens the entry's panel: a dialog over this page with JavaScript, the full page without. */
function DetailsLink({ entry }: { entry: EntryRef }) {
  return (
    <Link
      href={`/library/item/${entry.itemId}`}
      aria-label={`Details for ${entry.name}`}
      className={buttonVariants({ variant: "secondary" })}
    >
      Details
    </Link>
  );
}

// The play-again button shows only on a Finished row. It names the count this
// page showed, so a repeated click counts once.
function EntryControls({ entry }: { entry: EntryRef }) {
  const { entryId, status, playCount, again } = entry;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusChip status={status} />
      <DetailsLink entry={entry} />
      {status === "finished" && (
        <form action={playAgain}>
          <input type="hidden" name="entryId" value={entryId} />
          <input type="hidden" name="expected" value={playCount} />
          <SubmitButton>{again}</SubmitButton>
        </form>
      )}
      <form action={setStatus}>
        <input type="hidden" name="entryId" value={entryId} />
        <StatusSelect status={status} />
      </form>
      <form action={removeEntry}>
        <input type="hidden" name="entryId" value={entryId} />
        <SubmitButton>Remove</SubmitButton>
      </form>
    </div>
  );
}

/** My library's controls: the row's own, plus its note and its lists. Only ever the owner's (INV-002). */
export type Owner = RowControls & { extras: (entry: EntryRef) => ReactNode };

export function ownerControls({
  notes,
  lists,
  memberships,
}: {
  notes: Map<string, string>;
  lists: ListSummary[];
  memberships: Map<string, string[]>;
}): Owner {
  const extras = (entry: EntryRef) => (
    <EntryExtras entry={entry} note={notes.get(entry.entryId) ?? ""} lists={lists} on={memberships.get(entry.entryId) ?? []} />
  );
  return {
    entry: (entry) => (
      <>
        <EntryControls entry={entry} />
        {extras(entry)}
      </>
    ),
    showCount: (show) =>
      show.allSeasons.length > 0 && (
        <CountControl
          action={setSeasonExclusions}
          hidden={{ name: "showId", value: show.showId }}
          noun="season"
          items={show.allSeasons.map((s) => ({ id: s.seasonId, label: s.label, counted: !s.excluded }))}
        />
      ),
    seriesCount: (series) =>
      series.allBooks.length > 0 && (
        <CountControl
          action={setBookExclusions}
          hidden={{ name: "seriesId", value: series.seriesId }}
          noun="book"
          items={series.allBooks.map((b) => ({ id: b.itemId, label: b.label, counted: !b.excluded }))}
        />
      ),
    extras,
  };
}
