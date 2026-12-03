import { ArrowDown, ArrowUp, ArrowUpToLine, type LucideIcon } from "lucide-react";
import { placeUpNext, setStatus } from "@/app/library/actions";
import { dragName } from "@/app/library/drag-name";
import { muted, queuedRef, QueuedSummary } from "@/app/library/rows";
import { SortableQueue } from "@/app/library/sortable-queue";
import { SubmitButton } from "@/app/library/submit-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { type UpNextRow } from "@/lib/library/queries";
import { QUEUE_LABELS, targetFor, type Direction, type QueueType } from "@/lib/library/up-next-order";

// Moved here from My library (which is now a poster grid): a type tab on Home
// holds that type's whole queue. One queue per media type, each in the user's
// order (owner said, 2026-11-26), holding everything not started yet (owner
// said, 2026-11-27). Status changes other than Start, Remove, the note and the
// lists live in the entry's panel, which the row's title opens.

/** One type's whole queue, reorderable by drag or the Move buttons. The list scrolls on its own. */
export function Queue({ type, rows }: { type: QueueType; rows: UpNextRow[] }) {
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
          <div className="max-h-[36rem] overflow-y-auto">
            <SortableQueue
              label={`${label} up next`}
              items={rows.map((row) => ({
                entryId: row.entryId,
                title: dragName(row),
                row: <QueuedRow row={row} order={order} />,
              }))}
            />
          </div>
        ) : (
          <p className={`px-(--card-spacing) ${muted}`}>Nothing up next.</p>
        )}
      </Card>
    </section>
  );
}

/**
 * The queue narrowed to what's on the user's services, in the queue's order. Reordering
 * is off (no drag, no Move buttons) because a subset can't be reordered fairly; the line
 * under the list says so. A rent-only row carries a Rent chip.
 */
export function FilteredQueue({
  type,
  rows,
  total,
}: {
  type: QueueType;
  rows: { row: UpNextRow; rent: boolean }[];
  total: number;
}) {
  const id = `queue-${type}`;
  return (
    <section aria-labelledby={id}>
      <Card className="min-w-0 gap-3" size="sm">
        <h3 id={id} className="px-(--card-spacing) text-base font-semibold">
          {QUEUE_LABELS[type]}
        </h3>
        {rows.length > 0 && (
          <div className="max-h-[36rem] overflow-y-auto">
            <ul className="flex flex-col divide-y divide-border px-(--card-spacing)">
              {rows.map(({ row, rent }) => (
                <li key={row.entryId} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 py-3">
                  <QueuedSummary row={row} href={`/library/item/${queuedRef(row).itemId}`} posterSize="sm" />
                  <div className="flex w-full flex-wrap items-center gap-2">
                    <StartForm entryId={row.entryId} />
                    {rent && <Badge variant="outline">Rent</Badge>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className={`px-(--card-spacing) ${muted}`}>
          Showing {rows.length} of {total}. Clear the filter to reorder.
        </p>
      </Card>
    </section>
  );
}

function StartForm({ entryId }: { entryId: string }) {
  return (
    <form action={setStatus}>
      <input type="hidden" name="entryId" value={entryId} />
      <input type="hidden" name="status" value="in_progress" />
      <SubmitButton variant="default">Start</SubmitButton>
    </form>
  );
}

export function QueuedRow({ row, order }: { row: UpNextRow; order: string[] }) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
      <QueuedSummary row={row} href={`/library/item/${queuedRef(row).itemId}`} posterSize="sm" />
      <div className="flex w-full flex-wrap items-center gap-2">
        <StartForm entryId={row.entryId} />
        <MoveButton entryId={row.entryId} order={order} direction="up" label="Move up" icon={ArrowUp} />
        <MoveButton entryId={row.entryId} order={order} direction="down" label="Move down" icon={ArrowDown} />
        <MoveButton entryId={row.entryId} order={order} direction="top" label="Move to top" icon={ArrowUpToLine} />
      </div>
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
