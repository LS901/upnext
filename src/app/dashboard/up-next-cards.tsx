import Link from "next/link";
import { setStatus } from "@/app/library/actions";
import { QueueVisibility } from "@/app/library/queue-visibility";
import { queuedRef } from "@/app/library/rows";
import { SubmitButton } from "@/app/library/submit-button";
import { Poster } from "@/components/poster";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LibraryView, UpNextRow } from "@/lib/library/queries";
import { QUEUE_LABELS, QUEUE_TYPES, type QueueType } from "@/lib/library/up-next-order";
import { audiobookTitle, entryTitle } from "./titles";

/** A card on All shows the top of its queue; the type tab has the whole queue. */
const SHOWN = 3;

function rowTitle(row: UpNextRow): string {
  return row.kind === "season" ? entryTitle(row.showTitle, row.number) : audiobookTitle(row.title, row.version);
}

/**
 * Up next on Home's All tab: the Show boxes (the `upnext-hidden` cookie), then
 * the top of each queue the user shows and has something in, each with Start
 * and a Reorder link to that type's tab, where the whole queue is.
 */
export function UpNextCards({ upNext, hidden }: { upNext: LibraryView["upNext"]; hidden: QueueType[] }) {
  const counts = Object.fromEntries(QUEUE_TYPES.map((type) => [type, upNext[type].length])) as Record<QueueType, number>;
  const queues = QUEUE_TYPES.filter((type) => !hidden.includes(type) && upNext[type].length > 0);
  const allHidden = queues.length === 0 && QUEUE_TYPES.some((type) => upNext[type].length > 0);
  return (
    <>
      <QueueVisibility hidden={hidden} counts={counts} />
      {queues.length ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {queues.map((type) => (
            <QueueCard key={type} type={type} rows={upNext[type].slice(0, SHOWN)} />
          ))}
        </div>
      ) : (
        <p className="mt-4 text-muted-foreground">
          {allHidden ? "Your Up next queues are hidden. Tick one under Show to see it." : "Nothing up next."}
        </p>
      )}
    </>
  );
}

function QueueCard({ type, rows }: { type: QueueType; rows: UpNextRow[] }) {
  const id = `up-next-${type}`;
  const label = QUEUE_LABELS[type];
  return (
    <Card role="region" aria-labelledby={id} size="sm" className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h3 id={id}>{label}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul aria-label={`${label} up next`} className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.entryId} className="flex items-center gap-3">
              <Poster url={row.imageUrl} title={rowTitle(row)} size="sm" mediaType={type} />
              <h4 className="min-w-0 flex-1 font-medium break-words">
                <Link
                  href={`/library/item/${queuedRef(row).itemId}`}
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0"
                >
                  {rowTitle(row)}
                </Link>
              </h4>
              <form action={setStatus}>
                <input type="hidden" name="entryId" value={row.entryId} />
                <input type="hidden" name="status" value="in_progress" />
                <SubmitButton variant="default">Start</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        <Link
          href={`/?type=${type}`}
          className="inline-flex min-h-11 items-center self-start text-accent-text underline lg:min-h-0"
        >
          Reorder<span className="sr-only"> {label}</span>
        </Link>
      </CardContent>
    </Card>
  );
}
