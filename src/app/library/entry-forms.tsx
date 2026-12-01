import type { ReactNode } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import { NOTE_MAX } from "@/lib/library/notes";
import type { EntryStatus } from "@/lib/library/status";
import type { ListSummary } from "@/lib/lists";
import { addToList } from "../lists/actions";
import { removeEntry, retagEntry, saveNote, setStatus } from "./actions";
import { muted, type EntryRef } from "./rows";
import { SubmitButton } from "./submit-button";

// "Progress": which seasons or books count toward the row's progress. Native
// controls only, so it works without JavaScript; Save sets the exclusions to
// exactly the unticked ones (a repeat changes nothing). Each box's label names
// its own item, so a screen reader hears which one it is.
export function CountControl({
  action,
  hidden,
  noun,
  items,
  className = "mt-2 sm:pl-24",
}: {
  action: (formData: FormData) => Promise<void>;
  hidden: { name: string; value: string };
  noun: "season" | "book";
  items: { id: string; label: string; counted: boolean }[];
  /** Spacing around the disclosure; /library rows indent it under the poster. */
  className?: string;
}) {
  return (
    <details className={className}>
      <summary className="w-fit cursor-pointer rounded text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        Progress
      </summary>
      <form action={action} className="mt-2 flex flex-col gap-2">
        <input type="hidden" name={hidden.name} value={hidden.value} />
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex items-start gap-2 text-sm break-words">
                <input type="checkbox" name="counted" value={item.id} defaultChecked={item.counted} className="mt-1" />
                <span>
                  <span className="sr-only">Count this {noun}: </span>
                  {item.label}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div>
          <SubmitButton>Save</SubmitButton>
        </div>
      </form>
    </details>
  );
}

// Under each entry: the lists it's on, the Add to list select and its private
// note. Native controls only, so all of it works without JavaScript.
export function EntryExtras({ entry, note, lists, on }: { entry: EntryRef; note: string; lists: ListSummary[]; on: string[] }) {
  const onNames = lists.filter((l) => on.includes(l.id)).map((l) => l.name);
  const offered = lists.filter((l) => !on.includes(l.id));
  const noteId = `note-${entry.entryId}`;
  const listId = `add-${entry.entryId}`;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      {onNames.length > 0 && <p className={muted}>On {onNames.join(", ")}</p>}
      {offered.length > 0 && (
        <form action={addToList} className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="hidden" name="entryId" value={entry.entryId} />
          <label htmlFor={listId} className="sr-only">
            Add {entry.name} to a list
          </label>
          <select
            id={listId}
            name="listId"
            required
            className="h-11 w-full min-w-0 rounded-md border border-input bg-secondary px-3 text-sm text-foreground sm:w-64 lg:h-10"
          >
            {offered.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <SubmitButton>Add to list</SubmitButton>
        </form>
      )}
      <details>
        <summary className="w-fit cursor-pointer rounded text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Note
        </summary>
        <form action={saveNote} className="mt-2 flex flex-col gap-2">
          <input type="hidden" name="entryId" value={entry.entryId} />
          <label htmlFor={noteId} className="sr-only">
            Note for {entry.name}
          </label>
          <textarea
            id={noteId}
            name="body"
            rows={3}
            maxLength={NOTE_MAX}
            defaultValue={note}
            className="w-full min-w-0 rounded-md border border-input bg-secondary px-3 py-2 text-sm text-foreground"
          />
          <p className="text-xs text-muted-foreground">Only you can see your notes. Save it empty to delete it.</p>
          <div>
            <SubmitButton>Save note</SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}

const STATUS_BUTTONS: { status: EntryStatus; label: string }[] = [
  { status: "in_progress", label: "Start" },
  { status: "paused", label: "Pause" },
  { status: "finished", label: "Finish" },
  { status: "dropped", label: "Drop" },
  { status: "backlog", label: "Back to Up next" },
];

/** One button per status other than the current one; plain forms, so it works without JavaScript. */
export function StatusActions({ entryId, status }: { entryId: string; status: EntryStatus }) {
  return (
    <>
      {STATUS_BUTTONS.filter((b) => b.status !== status).map((b) => (
        <form key={b.status} action={setStatus}>
          <input type="hidden" name="entryId" value={entryId} />
          <input type="hidden" name="status" value={b.status} />
          <SubmitButton variant={b.status === "in_progress" ? "default" : "secondary"}>{b.label}</SubmitButton>
        </form>
      ))}
    </>
  );
}

const TYPE_OPTIONS = ["movie", "show", "game", "book", "other"] as const;

/** Changes the type of an own entry. */
export function RetagForm({ itemId, mediaType }: { itemId: string; mediaType: (typeof TYPE_OPTIONS)[number] }) {
  return (
    <form action={retagEntry} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <label htmlFor={`retag-${itemId}`} className="text-sm text-muted-foreground">
        Type
      </label>
      <select
        id={`retag-${itemId}`}
        name="mediaType"
        defaultValue={mediaType}
        className="h-11 min-w-0 rounded-md border border-input bg-secondary px-3 text-sm text-foreground lg:h-10"
      >
        {TYPE_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {TYPE_LABELS[t]}
          </option>
        ))}
      </select>
      <SubmitButton>Save</SubmitButton>
    </form>
  );
}

/**
 * A link from the panel to the panel itself (the Remove step and its Cancel).
 * In the dialog it replaces the history entry, so Esc (which goes back) still
 * closes the dialog, and it isn't prefetched: a prefetched link changed the URL
 * but kept the old panel. On the full page it's a plain link that loads the
 * page, because a client-side navigation from any page to a panel URL opens the
 * dialog (the `@modal` interception), even from the panel's own page.
 */
export function PanelLink({ href, inDialog, children }: { href: string; inDialog: boolean; children: ReactNode }) {
  const className = buttonVariants({ variant: "secondary" });
  return inDialog ? (
    <Link replace prefetch={false} href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

/** Asks before removing; Cancel is a link back to the panel. */
export function RemoveConfirm({
  entryId,
  title,
  mediaType,
  cancelHref,
  inDialog,
}: {
  entryId: string;
  title: string;
  mediaType: string;
  cancelHref: string;
  inDialog: boolean;
}) {
  return (
    <div className="flex flex-col gap-3" role="group" aria-label="Confirm remove">
      <p className="text-sm break-words">{`Remove ${title} from your library? Its note, play count and list places go too.`}</p>
      <div className="flex flex-wrap items-center gap-2">
        <form action={removeEntry}>
          <input type="hidden" name="entryId" value={entryId} />
          <input type="hidden" name="returnTo" value={`/library?type=${mediaType}`} />
          <SubmitButton variant="default">Remove</SubmitButton>
        </form>
        <PanelLink href={cancelHref} inDialog={inDialog}>
          Cancel
        </PanelLink>
      </div>
    </div>
  );
}
