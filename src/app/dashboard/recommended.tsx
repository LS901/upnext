import { Suspense } from "react";
import { NoRecommendations, RecommendationsSkeleton, Row } from "@/app/search/recommendations";
import type { TabType } from "@/lib/library/type-filter";
import { rowsForDashboard } from "@/lib/recommendations/genres";
import { getGenreEntries, getPins } from "@/lib/recommendations/library";
import { createClient } from "@/lib/supabase/server";

const NO_SEARCH = { q: "", exclude: [] };

/**
 * Home's Recommended column: rowsForDashboard's genre rows (pins, then what's
 * In progress, then the library's top genres) for the tab, each in its own
 * boundary so a slow provider holds up only its row. An Add comes back to
 * `returnTo` (this tab). Only the type and genre reach a provider, and the
 * library is filtered out after the cache (INV-006). Reads the session, so it
 * renders inside <Suspense>.
 */
export async function Recommended({ userId, tab, returnTo }: { userId: string; tab: TabType; returnTo: string }) {
  const supabase = await createClient();
  const [entries, pins] = await Promise.all([getGenreEntries(supabase, userId), getPins(supabase, userId)]);
  const rows = rowsForDashboard(entries, pins, tab);
  if (!rows.length) return <NoRecommendations />;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {rows.map((row) => (
        <Suspense key={`${row.mediaType}:${row.genre}`} fallback={<RecommendationsSkeleton />}>
          <Row row={row} userId={userId} state={NO_SEARCH} returnTo={returnTo} compact />
        </Suspense>
      ))}
      {/*
        Shown only once it is the column's only element: every row has settled
        (no skeleton left) and none rendered, because a provider failed or
        everything suggested is already in the library. Each row keeps its own
        boundary, so this waits on nothing.
      */}
      <p className="hidden text-muted-foreground only:block">Suggestions are unavailable right now.</p>
    </div>
  );
}
