import { cookies } from "next/headers";
import { Library } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { RecommendationsSkeleton } from "@/app/search/recommendations";
import { EmptyState } from "@/components/empty-state";
import { TypeTabs } from "@/components/type-tabs";
import { getDashboard } from "@/lib/library/dashboard";
import { filterView, tabCounts, type TabType } from "@/lib/library/type-filter";
import { HIDDEN_COOKIE, parseHidden, QUEUE_TYPES } from "@/lib/library/up-next-order";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Numbers } from "./numbers";
import { RecentlyFinished } from "./recently-finished";
import { Recommended } from "./recommended";
import { ReleaseRadar } from "./release-radar";
import { Spotlight } from "./spotlight";
import { UpNextCards } from "./up-next-cards";
import { Queue } from "./up-next-queue";

const hrefFor = (t: TabType) => (t === "all" ? "/" : `/?type=${t}`);

/**
 * The signed-in home page, one dashboard per tab: the numbers, the In progress
 * spotlight, then Up next, Release radar and Recommended side by side from
 * `lg` (stacked below it), then Recently finished. It reads only the user's own
 * library (INV-001).
 */
export async function Dashboard({ userId, type }: { userId: string; type: TabType }) {
  const hidden = parseHidden((await cookies()).get(HIDDEN_COOKIE)?.value);
  // After the cookie read, so the current time is request time.
  const today = new Date().toISOString().slice(0, 10);
  const { library, stats, radar, recentlyFinished } = await getDashboard(await createClient(), userId, today, type, hidden);
  const counts = tabCounts(library);
  const view = filterView(library, type);
  const empty = !view.groups.length && QUEUE_TYPES.every((t) => !view.upNext[t].length);

  const tabs = <TypeTabs current={type} counts={counts} hideWhenEmpty={["other"]} hrefFor={hrefFor} />;
  // Other has no provider, so no Recommended column; a missing column's room goes to its neighbours.
  const recommended = type !== "other";
  const columns = {
    upNext: recommended ? "lg:col-span-4" : radar.length ? "lg:col-span-7" : "lg:col-span-12",
    radar: recommended ? "lg:col-span-3" : "lg:col-span-5",
    recommended: radar.length ? "lg:col-span-5" : "lg:col-span-8",
  };

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Home</h1>
      {empty && type !== "all" ? (
        <>
          {tabs}
          <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-muted-foreground">
            Nothing here yet.{" "}
            <Link href="/search" className="inline-flex min-h-11 items-center text-accent-text underline lg:min-h-0">
              Search
            </Link>{" "}
            to add something.
          </p>
        </>
      ) : empty ? (
        <EmptyState
          icon={Library}
          text="Nothing in your library yet."
          action={{ href: "/search", label: "Search to add something" }}
        />
      ) : (
        <>
          {tabs}
          <Numbers stats={stats} />
          <Spotlight view={view} today={today} />
          <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-6">
            <section aria-labelledby="up-next" className={cn("flex min-w-0 flex-col gap-3", columns.upNext)}>
              <h2 id="up-next" className="text-xl font-semibold">
                Up next
              </h2>
              {type === "all" ? (
                <UpNextCards upNext={view.upNext} hidden={hidden} />
              ) : (
                <Queue type={type} rows={view.upNext[type]} />
              )}
            </section>
            <ReleaseRadar radar={radar} today={today} className={cn("min-w-0", columns.radar)} />
            {recommended && (
              <section aria-labelledby="recommended" className={cn("flex min-w-0 flex-col gap-3", columns.recommended)}>
                <h2 id="recommended" className="text-xl font-semibold">
                  Recommended
                </h2>
                <Suspense fallback={<RecommendationsSkeleton />}>
                  <Recommended userId={userId} tab={type} returnTo={hrefFor(type)} />
                </Suspense>
              </section>
            )}
          </div>
          <RecentlyFinished finished={recentlyFinished} today={today} />
        </>
      )}
    </div>
  );
}
