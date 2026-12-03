import { cookies } from "next/headers";
import { Check, Library } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { RecommendationsSkeleton } from "@/app/search/recommendations";
import { EmptyState } from "@/components/empty-state";
import { TypeTabs } from "@/components/type-tabs";
import { getDashboard } from "@/lib/library/dashboard";
import { filterView, tabCounts, type TabType } from "@/lib/library/type-filter";
import { HIDDEN_COOKIE, parseHidden, QUEUE_TYPES } from "@/lib/library/up-next-order";
import { queuedRef } from "@/app/library/rows";
import { type UpNextRow } from "@/lib/library/queries";
import { createClient } from "@/lib/supabase/server";
import { getWatchCatalogue } from "@/lib/watch/catalogue";
import { filterQueue, usableServices } from "@/lib/watch/queue-filter";
import { getQueueProviders } from "@/lib/watch/queue-providers";
import { getWatchSettings } from "@/lib/watch/settings";
import { cn } from "@/lib/utils";
import { NewSeasons } from "./new-seasons";
import { Numbers } from "./numbers";
import { RecentlyFinished } from "./recently-finished";
import { Recommended } from "./recommended";
import { ReleaseRadar } from "./release-radar";
import { Spotlight } from "./spotlight";
import { UpNextCards } from "./up-next-cards";
import { FilteredQueue, Queue } from "./up-next-queue";

const hrefFor = (t: TabType) => (t === "all" ? "/" : `/?type=${t}`);

/**
 * The signed-in home page, one dashboard per tab: the numbers, the In progress
 * spotlight, then Up next, Release radar and Recommended side by side from
 * `lg` (stacked below it), then Recently finished. It reads only the user's own
 * library (INV-001).
 */
export async function Dashboard({ userId, type, services = false }: { userId: string; type: TabType; services?: boolean }) {
  const hidden = parseHidden((await cookies()).get(HIDDEN_COOKIE)?.value);
  // After the cookie read, so the current time is request time.
  const today = new Date().toISOString().slice(0, 10);
  const { library, stats, radar, recentlyFinished, newSeasons } = await getDashboard(await createClient(), userId, today, type, hidden);
  const counts = tabCounts(library);
  const view = filterView(library, type);
  // "On my services" exists on Movies and TV only; elsewhere `services` is ignored.
  const filterable = type === "movie" || type === "show";
  const empty = !view.groups.length && QUEUE_TYPES.every((t) => !view.upNext[t].length);
  const filter = filterable && !empty ? await servicesFilter(await createClient(), userId, type, view.upNext[type], services) : null;

  const tabs = <TypeTabs current={type} counts={counts} hideWhenEmpty={["other"]} hrefFor={hrefFor} />;
  // Other has no provider, so no Recommended column; a missing column's room goes to its neighbours.
  const recommended = type !== "other";
  // The radar and New seasons share one column; either alone still takes the room.
  const side = radar.length > 0 || newSeasons.length > 0;
  const columns = {
    upNext: recommended ? "lg:col-span-4" : side ? "lg:col-span-7" : "lg:col-span-12",
    radar: recommended ? "lg:col-span-3" : "lg:col-span-5",
    recommended: side ? "lg:col-span-5" : "lg:col-span-8",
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
              {filter?.control}
              {type === "all" ? (
                <UpNextCards upNext={view.upNext} hidden={hidden} />
              ) : filter?.matches && filterable ? (
                <FilteredQueue type={type} rows={filter.matches} total={view.upNext[type].length} />
              ) : (
                <Queue type={type} rows={view.upNext[type]} />
              )}
            </section>
            {side && (
              <div className={cn("flex min-w-0 flex-col gap-8", columns.radar)}>
                <ReleaseRadar radar={radar} today={today} className="min-w-0" />
                <NewSeasons seasons={newSeasons} today={today} className="min-w-0" />
              </div>
            )}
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

const linkClass =
  "inline-flex min-h-11 items-center gap-1 text-accent-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0";

/**
 * The "On my services" control above a Movies or TV queue and, while it is on, the
 * queue's matches. Only services the user's country offers can match. With none
 * saved the control is a link to Settings instead.
 */
async function servicesFilter(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  type: "movie" | "show",
  rows: UpNextRow[],
  on: boolean,
): Promise<{ control: React.ReactNode; matches: { row: UpNextRow; rent: boolean }[] | null }> {
  const settings = await getWatchSettings(supabase, userId);
  // The catalogue (a TMDB call) is read only while the filter is on; the control only
  // needs to know whether any services are saved (setWatchServices validated them).
  const mine = on && settings.serviceIds.length
    ? usableServices(settings.serviceIds, settings.region, await getWatchCatalogue())
    : settings.serviceIds;
  if (!mine.length) {
    return {
      control: (
        <p>
          <Link href="/settings" className={linkClass}>
            Pick your services
          </Link>
        </p>
      ),
      matches: null,
    };
  }
  const control = on ? (
    <p className="flex flex-wrap items-center gap-x-4">
      <Link href={`/?type=${type}&services=1`} aria-current="true" className={`${linkClass} font-semibold`}>
        <Check aria-hidden="true" className="size-4" />
        On my services
      </Link>
      <Link href={`/?type=${type}`} className={linkClass}>
        Show all
      </Link>
    </p>
  ) : (
    <p>
      <Link href={`/?type=${type}&services=1`} className={linkClass}>
        On my services
      </Link>
    </p>
  );
  if (!on) return { control, matches: null };
  const providers = await getQueueProviders(supabase, [...new Set(rows.map((r) => queuedRef(r).itemId))]);
  return { control, matches: filterQueue(rows, providers, settings.region, mine) };
}
