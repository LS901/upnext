import type { ReactNode } from "react";
import Link from "next/link";
import { Poster } from "@/components/poster";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { playCountLine } from "@/lib/format/plays";
import { formatScore } from "@/lib/format/score";
import { startedLabel } from "@/lib/format/started";
import { TYPE_LABELS } from "@/lib/format/type-labels";
import { itemPanel, type ItemPanel } from "@/lib/library/panel";
import type { LibraryView } from "@/lib/library/queries";
import { libraryTiles } from "@/lib/library/tiles";

/**
 * Home's In progress spotlight: a card per item with something In progress (a
 * show's seasons together, a book's versions together), with its stats. Each
 * card is a link to the entry's panel. Takes the view already filtered to the
 * tab. Nothing when nothing is In progress. No synopsis (INV-004).
 */
export function Spotlight({ view, today }: { view: LibraryView; today: string }) {
  const panels = libraryTiles(view)
    .filter((tile) => tile.inProgress)
    .flatMap((tile) => {
      const panel = itemPanel(view, tile.itemId);
      return panel ? [panel] : [];
    });
  if (!panels.length) return null;
  return (
    <section aria-labelledby="in-progress" className="flex flex-col gap-3">
      <h2 id="in-progress" className="text-xl font-semibold">
        In progress
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {panels.map((panel) => (
          <SpotlightCard key={panel.itemId} panel={panel} today={today} />
        ))}
      </ul>
    </section>
  );
}

function SpotlightCard({ panel, today }: { panel: ItemPanel; today: string }) {
  const active = panel.entries.filter((e) => e.status === "in_progress");
  const started = active
    .map((e) => e.startedAt)
    .filter((d): d is string => d !== null)
    .sort()[0];
  const labels = active.map((e) => e.label).filter((l): l is string => l !== null);
  const played = panel.entries.flatMap((e) => {
    const line = playCountLine(panel.mediaType, e.version, e.playCount);
    return line ? [e.label ? `${e.label}: ${line}` : line] : [];
  });
  const score = formatScore(panel.score, panel.scoreCount, panel.providerName);
  return (
    <li className="relative flex min-w-0 gap-4 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-secondary/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring motion-reduce:transition-none">
      <Poster url={panel.imageUrl} title={panel.title} size="md" mediaType={panel.mediaType} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="font-semibold [overflow-wrap:anywhere]">
          {/* The whole card is the link's target: its ::after covers the card. */}
          <Link href={`/library/item/${panel.itemId}`} className="outline-none after:absolute after:inset-0 after:rounded-xl">
            {panel.title}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">{[TYPE_LABELS[panel.mediaType], ...labels].join(" · ")}</p>
        <dl className="grid min-w-0 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {started && <Stat term="Started">{startedLabel(started, today, "in_progress")}</Stat>}
          {panel.progress && (
            <Stat term="Progress">
              <Progress
                value={Math.round((panel.progress.done / panel.progress.total) * 100)}
                aria-label={panel.progress.label}
                className="mt-1.5 mb-1 max-w-40"
              />
              {panel.seriesName ? `${panel.seriesName} · ${panel.progress.label}` : panel.progress.label}
            </Stat>
          )}
          {panel.length && <Stat term="Length">{panel.length}</Stat>}
          {played.length > 0 && (
            <Stat term="Played">
              {played.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </Stat>
          )}
          {score && <Stat term="Score">{score}</Stat>}
          {panel.genres.length > 0 && (
            <Stat term="Genres">
              <span className="flex flex-wrap gap-1.5">
                {panel.genres.map((g) => (
                  <Badge key={g} variant="secondary">
                    {g}
                  </Badge>
                ))}
              </span>
            </Stat>
          )}
        </dl>
      </div>
    </li>
  );
}

function Stat({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
