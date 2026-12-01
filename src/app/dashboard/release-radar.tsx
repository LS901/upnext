import Link from "next/link";
import { Poster } from "@/components/poster";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import { formatDay, untilLabel, type RadarEntry } from "@/lib/library/dashboard-summary";
import { cn } from "@/lib/utils";
import { audiobookTitle, entryTitle } from "./titles";

/** Up next entries that are not out yet, soonest first, each linking to its panel. Only rendered when there are some. */
export function ReleaseRadar({ radar, today, className }: { radar: RadarEntry[]; today: string; className?: string }) {
  if (!radar.length) return null;
  return (
    <section aria-labelledby="release-radar" className={cn("flex flex-col gap-3", className)}>
      <h2 id="release-radar" className="text-xl font-semibold">
        Release radar
      </h2>
      <ul className="flex flex-col gap-3">
        {radar.map((e) => {
          const title = audiobookTitle(entryTitle(e.title, e.seasonNumber), e.bookVersion);
          return (
            <li key={e.entryId} className="flex items-center gap-3">
              <Poster url={e.imageUrl} title={title} size="sm" mediaType={e.mediaType} />
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">
                  <Link
                    href={`/library/item/${e.itemId}`}
                    className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0"
                  >
                    {title}
                  </Link>
                </p>
                <p className="text-sm text-muted-foreground">
                  {TYPE_LABELS[e.mediaType]} · {formatDay(e.releaseDate, today)} · {untilLabel(e.releaseDate, today)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
