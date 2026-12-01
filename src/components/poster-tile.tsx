import Link from "next/link";
import { Poster } from "@/components/poster";
import { StatusChip } from "@/components/status-chip";
import { Badge } from "@/components/ui/badge";
import { STATUS_LABELS } from "@/lib/library/status";
import type { LibraryTile } from "@/lib/library/tiles";
import { cn } from "@/lib/utils";

/**
 * One poster in a grid, as a link to `href`. In progress tiles carry a 2px
 * ring and the words "In progress"; every other status is a chip, so status
 * is never colour alone. The link's name is its own text: the title, the caption (when
 * there is one) and the status text. It carries no aria-label, because a label
 * that differs from the visible text fails WCAG 2.5.3 (Label in Name).
 */
export function PosterTile({ tile, href }: { tile: LibraryTile; href: string }) {
  const status = STATUS_LABELS[tile.status];
  return (
    <Link
      href={href}
      className="group flex min-w-0 flex-col gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <span className={cn("block rounded-md", tile.inProgress && "ring-2 ring-primary ring-offset-2 ring-offset-background")}>
        <Poster url={tile.imageUrl} title={tile.title} size="fluid" mediaType={tile.mediaType} />
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="line-clamp-2 text-sm leading-snug font-medium [overflow-wrap:anywhere]">{tile.title}</span>
        {tile.caption && <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{tile.caption}</span>}
        {tile.inProgress ? <Badge>{status}</Badge> : <StatusChip status={tile.status} />}
      </span>
    </Link>
  );
}
