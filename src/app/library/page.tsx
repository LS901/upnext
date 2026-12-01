import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PosterTile } from "@/components/poster-tile";
import { TypeTabs } from "@/components/type-tabs";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getMyLibrary } from "@/lib/library/queries";
import { filterView, parseTabType, tabCounts } from "@/lib/library/type-filter";
import { libraryTiles } from "@/lib/library/tiles";
import { createClient } from "@/lib/supabase/server";
import { FocusHeading } from "./focus-heading";

export const metadata: Metadata = { title: "My library" };

export default function LibraryPage({ searchParams }: PageProps<"/library">) {
  return (
    <main className="mx-auto w-full max-w-4xl min-w-0 flex-1 px-4 py-10 sm:px-6">
      <h1 id="library-heading" tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">
        My library
      </h1>
      {/* Reads the session, so it renders at request time. */}
      <Suspense>
        <Library searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Library({ searchParams }: Pick<PageProps<"/library">, "searchParams">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const type = parseTabType((await searchParams).type);
  const full = await getMyLibrary(await createClient(), user.id);
  const tiles = libraryTiles(filterView(full, type));
  const tabs = (
    <TypeTabs
      current={type}
      counts={tabCounts(full)}
      hideWhenEmpty={["other"]}
      hrefFor={(t) => (t === "all" ? "/library" : `/library?type=${t}`)}
    />
  );
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Suspense>
        <FocusHeading target="library-heading" />
      </Suspense>
      {tabs}
      {tiles.length ? (
        <ul aria-label="Library" className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
          {tiles.map((tile) => (
            <li key={tile.itemId} className="min-w-0">
              <PosterTile tile={tile} href={`/library/item/${tile.itemId}`} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-muted-foreground">
          Nothing here yet.{" "}
          <Link href="/search" className="inline-flex min-h-11 items-center text-accent-text underline lg:min-h-0">
            Search
          </Link>{" "}
          to add something.
        </p>
      )}
    </div>
  );
}
