import { Suspense } from "react";
import { EntryDialogTitle } from "@/app/entry-dialog";
import { ItemPanelSkeleton, ItemPanelView } from "@/app/library/item/[itemId]/item-panel";

// An in-app link to /library/item/{id} opens the panel here, in a dialog (see
// layout.tsx) over the page it came from. A reload or a direct visit gets the
// full page (`app/library/item/[itemId]/page.tsx`) instead.

export default function EntryDialogPage({ params, searchParams }: PageProps<"/library/item/[itemId]">) {
  return (
    // Reads the session, so it renders at request time. The skeleton opens the dialog at once.
    <Suspense fallback={<ItemPanelSkeleton titleAs={EntryDialogTitle} />}>
      <Panel params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Panel({ params, searchParams }: Pick<PageProps<"/library/item/[itemId]">, "params" | "searchParams">) {
  const { itemId } = await params;
  const { remove } = await searchParams;
  // The title names the dialog, so it is the dialog's own heading.
  return (
    <ItemPanelView itemId={itemId} remove={typeof remove === "string" ? remove : null} titleAs={EntryDialogTitle} inDialog />
  );
}
