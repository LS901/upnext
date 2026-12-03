import { Suspense } from "react";
import { bookVersionsInLibrary, inLibrary, itemKey, type BookVersion } from "@/lib/library/in-library";
import { rowsFor, rowTitle, type GenreRow } from "@/lib/recommendations/genres";
import { dismissedAmong, getGenreEntries, getPins } from "@/lib/recommendations/library";
import { suggestByGenre } from "@/lib/recommendations/suggest";
import type { SearchResult } from "@/lib/providers/types";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { DismissRow } from "./dismissable";
import type { SearchState } from "./params";
import { ResultCard } from "./result-card";

/** Suggestions shown per row, after the ones already in the library are dropped. */
const SHOWN_PER_ROW = 10;

/**
 * Recommendation rows under an empty search box: the user's pinned genres,
 * then their library's top genres (pickRows). Only the type and the genre go to
 * a provider, and each row's suggestions are cached per (type, genre) for
 * everyone (INV-006); which of them the user owns is worked out here, per user.
 * A type hidden with the Hide boxes gets no rows.
 */
export async function Recommendations({ userId, state }: { userId: string; state: SearchState }) {
  const supabase = await createClient();
  const [entries, pins] = await Promise.all([getGenreEntries(supabase, userId), getPins(supabase, userId)]);
  if (!pins.length && !entries.some((e) => e.mediaType !== "other" && e.genres.length)) {
    return <NoRecommendations />;
  }
  const rows = rowsFor(entries, pins, state.exclude);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {rows.map((row) => (
        // Each row in a boundary of its own: a slow provider holds up only its rows.
        <Suspense key={`${row.mediaType}:${row.genre}`} fallback={<RowSkeleton />}>
          <Row row={row} userId={userId} state={state} />
        </Suspense>
      ))}
    </div>
  );
}

/**
 * One genre row. `returnTo` is where an Add lands afterwards (Home passes its
 * tab); `compact` is Home's smaller version, a level down (an h3 under its
 * Recommended heading) with narrower cards.
 */
export async function Row({
  row,
  userId,
  state,
  returnTo,
  compact = false,
}: {
  row: GenreRow;
  userId: string;
  state: SearchState;
  returnTo?: string;
  compact?: boolean;
}) {
  const suggestions = await suggestByGenre(row.mediaType, row.genre);
  // A failing provider, or a genre with nothing in it: the row is simply absent.
  if (!suggestions.length) return null;

  const supabase = await createClient();
  const keyOf = (r: SearchResult) => itemKey(r.provider, r.mediaType, r.providerId);
  const isBook = row.mediaType === "book";
  const [owned, versions, dismissed] = await Promise.all([
    isBook ? new Set<string>() : inLibrary(supabase, userId, suggestions.map(keyOf)),
    isBook ? bookVersionsInLibrary(supabase, userId, suggestions.map((r) => r.providerId)) : new Map<string, Set<BookVersion>>(),
    dismissedAmong(supabase, userId, suggestions),
  ]);
  // Never anything already in the library (a book counts as owned in either
  // version) or that the user said Not interested to; the rest of the pool fills in.
  const shown = suggestions
    .filter((r) => !owned.has(keyOf(r)) && !versions.has(r.providerId) && !dismissed.has(keyOf(r)))
    .slice(0, SHOWN_PER_ROW);
  // Nothing to show: no row, unless the user dismissed their way to the end of
  // it. Then the row stays (with its Undo, and focus on it) and says so.
  const emptied = !shown.length && suggestions.some((r) => dismissed.has(keyOf(r)));
  if (!shown.length && !emptied) return null;

  const title = rowTitle(row.mediaType, row.genre);
  const id = `recs-${row.mediaType}-${encodeURIComponent(row.genre).replace(/[^A-Za-z0-9-]/g, "_")}`;
  const Heading = compact ? "h3" : "h2";
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <DismissRow
        heading={
          <Heading id={id} className={cn("font-semibold [overflow-wrap:anywhere]", compact ? "text-base" : "text-lg")}>
            {title}
          </Heading>
        }
      >
        {emptied && <p className="text-sm text-muted-foreground">Nothing more to suggest here for now.</p>}
        {/* Scrolls inside itself, so the page never scrolls sideways; every card holds a focusable control. */}
        <ul className={cn("-m-1 flex gap-3 overflow-x-auto p-1 pb-3", emptied && "hidden")}>
          {shown.map((r) => (
            <ResultCard
              key={keyOf(r)}
              result={r}
              owned={false}
              versions={new Set()}
              state={state}
              heading={compact ? "h4" : "h3"}
              className={compact ? "w-64 shrink-0" : "w-72 shrink-0"}
              returnTo={returnTo}
              dismissable
            />
          ))}
        </ul>
      </DismissRow>
    </section>
  );
}

/** A quiet placeholder while a row loads: no text, hidden from screen readers. */
function RowSkeleton() {
  return (
    <div aria-hidden="true" data-recs-loading="" className="flex flex-col gap-3">
      <div className="h-6 w-56 max-w-full rounded bg-secondary motion-safe:animate-pulse" />
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-36 w-72 shrink-0 rounded-xl bg-secondary/60 motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}

/** What shows when there's nothing to base a suggestion on yet. */
export function NoRecommendations() {
  return <p className="text-muted-foreground">Add a few things and we&apos;ll suggest more like them.</p>;
}

export function RecommendationsSkeleton() {
  return <RowSkeleton />;
}
