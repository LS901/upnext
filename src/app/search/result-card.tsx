import Link from "next/link";
import { Check } from "lucide-react";
import { Poster } from "@/components/poster";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/app/library/submit-button";
import { Card } from "@/components/ui/card";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import type { BookVersion } from "@/lib/library/in-library";
import type { SearchResult } from "@/lib/providers/types";
import { cn } from "@/lib/utils";
import { addItem } from "./actions";
import { DismissButton, Dismissable } from "./dismissable";
import { pickerHref, type SearchState } from "./params";

// The card for one search result, also used by the recommendation rows.

// Stays a (disabled) button: e2e and screen readers know it by that role.
function OwnedButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      className="inline-flex h-11 items-center gap-1.5 rounded-md border border-input bg-secondary px-3 text-sm font-medium text-accent-text lg:h-9"
    >
      <Check aria-hidden="true" className="size-4" />
      {label}
    </button>
  );
}

// `version` is set for books only: print, or audio.
function AddForm({
  result: r,
  state,
  label,
  version,
  returnTo,
}: {
  result: SearchResult;
  state: SearchState;
  label: string;
  version?: BookVersion;
  returnTo?: string;
}) {
  return (
    <form action={addItem}>
      <input type="hidden" name="provider" value={r.provider} />
      <input type="hidden" name="mediaType" value={r.mediaType} />
      <input type="hidden" name="providerId" value={r.providerId} />
      {version && <input type="hidden" name="version" value={version} />}
      <input type="hidden" name="q" value={state.q} />
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      {state.exclude.map((type) => (
        <input key={type} type="hidden" name="exclude" value={type} />
      ))}
      {/* Says "Adding…" at once and ignores a second click while the add saves. */}
      <SubmitButton variant="default" pendingLabel="Adding…">
        {label}
      </SubmitButton>
    </form>
  );
}

/**
 * `heading` is the level of the card's title: h2 in the results, h3 under a
 * row's own h2, h4 in Home's rows. `dismissable` (recommendation rows only)
 * adds Not interested, which hides the title from the user's rows.
 */
export function ResultCard({
  result: r,
  owned,
  versions,
  state,
  heading: Heading = "h2",
  className,
  returnTo,
  dismissable = false,
}: {
  result: SearchResult;
  owned: boolean;
  versions: ReadonlySet<BookVersion>;
  state: SearchState;
  heading?: "h2" | "h3" | "h4";
  className?: string;
  returnTo?: string;
  dismissable?: boolean;
}) {
  const suggestion = { provider: r.provider, mediaType: r.mediaType, providerId: r.providerId, title: r.title };
  const card = (
    <Card size="sm" className={cn("relative flex-row items-center gap-4 px-4", className && "h-full")}>
      {/* Wrapped so the img isn't the Card's first child: Card treats that as a full-bleed cover (no top padding). */}
      <div className="shrink-0">
        <Poster url={r.imageUrl} title={r.title} size="md" mediaType={r.mediaType} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {/* Clear of the Not interested icon in the corner. */}
        <Heading className={cn("text-base font-medium [overflow-wrap:anywhere]", dismissable && "pr-9 lg:pr-7")}>{r.title}</Heading>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">{TYPE_LABELS[r.mediaType]}</Badge>
          {r.year !== null && <span className="tabular-nums">{r.year}</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {r.mediaType === "book" ? (
            <>
              {versions.has("print") ? (
                <OwnedButton label="In your library" />
              ) : (
                <AddForm result={r} state={state} label="Add" version="print" returnTo={returnTo} />
              )}
              {versions.has("audio") ? (
                <OwnedButton label="Audiobook in your library" />
              ) : (
                r.hasAudiobook && <AddForm result={r} state={state} label="Add audiobook" version="audio" returnTo={returnTo} />
              )}
            </>
          ) : (
            <>
              {owned && <OwnedButton label="In your library" />}
              {r.mediaType === "show" ? (
                <Link href={pickerHref(r.providerId, state)} className={buttonVariants({ variant: "secondary" })}>
                  Choose seasons
                </Link>
              ) : (
                !owned && <AddForm result={r} state={state} label="Add" returnTo={returnTo} />
              )}
            </>
          )}
        </div>
      </div>
      {/* Last in the card, so it comes after the title and Add in tab order; it sits in the corner. */}
      {dismissable && <DismissButton suggestion={suggestion} />}
    </Card>
  );
  // A recommendation card's list item can shrink out of its row (Dismissable).
  return dismissable ? (
    <Dismissable suggestion={suggestion} className={className}>
      {card}
    </Dismissable>
  ) : (
    <li className={className}>{card}</li>
  );
}
