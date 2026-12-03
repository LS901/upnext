import Link from "next/link";
import { addNewSeason, skipNewSeason } from "@/app/library/actions";
import { SubmitButton } from "@/app/library/submit-button";
import { Poster } from "@/components/poster";
import { formatDay, untilLabel } from "@/lib/library/dashboard-summary";
import type { CatalogueSeason } from "@/lib/library/new-seasons";
import { cn } from "@/lib/utils";
import { entryTitle } from "./titles";

/** The date line: "Aired 12 Nov", "Airs 20 Dec · in 17 days", or "Date not announced". */
function dateLine(airDate: string | null, today: string): string {
  if (!airDate) return "Date not announced";
  return airDate <= today
    ? `Aired ${formatDay(airDate, today)}`
    : `Airs ${formatDay(airDate, today)} · ${untilLabel(airDate, today)}`;
}

/** Seasons of shows the user follows that they haven't added. Only rendered when there are some. */
export function NewSeasons({ seasons, today, className }: { seasons: CatalogueSeason[]; today: string; className?: string }) {
  if (!seasons.length) return null;
  return (
    <section aria-labelledby="new-seasons" className={cn("flex flex-col gap-3", className)}>
      <h2 id="new-seasons" className="text-xl font-semibold">
        New seasons
      </h2>
      <ul className="flex flex-col gap-3">
        {seasons.map((s) => {
          const title = entryTitle(s.showTitle, s.seasonNumber);
          return (
            <li key={s.seasonId} className="flex items-center gap-3">
              <Poster url={s.imageUrl} title={title} size="sm" mediaType="show" />
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">
                  <Link
                    href={`/library/item/${s.showId}`}
                    className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0"
                  >
                    {title}
                  </Link>
                </p>
                <p className="text-sm text-muted-foreground">{dateLine(s.airDate, today)}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <form action={addNewSeason}>
                    <input type="hidden" name="seasonId" value={s.seasonId} />
                    <SubmitButton variant="default" size="sm">
                      Add to Up next
                    </SubmitButton>
                  </form>
                  <form action={skipNewSeason}>
                    <input type="hidden" name="seasonId" value={s.seasonId} />
                    <SubmitButton size="sm">Skip</SubmitButton>
                  </form>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
