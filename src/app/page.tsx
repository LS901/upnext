import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/current-user";
import { parseTabType } from "@/lib/library/type-filter";
import { createClient } from "@/lib/supabase/server";
import { syncOnHome } from "@/lib/youtube/sync";
import { Dashboard } from "./dashboard/dashboard";
import { Landing } from "./dashboard/landing";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    // Wide, so Home's dashboard fills the screen; the landing keeps its own narrower measure.
    <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col px-4 py-8 sm:px-6">
      {/* Reads the session, so it renders at request time. */}
      <Suspense>
        <HomeContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function HomeContent({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const user = await getCurrentUser();
  if (!user) return <Landing />;
  const params = await searchParams;
  const type = parseTabType(params.type);
  // New videos from the user's YouTube playlist, at most once an hour, before the
  // dashboard reads the library; a failure is logged and never breaks Home. After
  // searchParams, so it runs on a real visit, not while a link to Home prefetches.
  await syncOnHome(await createClient(), user.id);
  return <Dashboard userId={user.id} type={type} services={params.services === "1"} />;
}
