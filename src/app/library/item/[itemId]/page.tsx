import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemPanelSkeleton, ItemPanelView } from "./item-panel";

export const metadata: Metadata = { title: "Entry" };

export default function ItemPage({ params, searchParams }: PageProps<"/library/item/[itemId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl min-w-0 flex-1 px-4 py-10 sm:px-6">
      {/* Reads the session, so it renders at request time. */}
      <Suspense fallback={<ItemPanelSkeleton />}>
        <Panel params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Panel({ params, searchParams }: Pick<PageProps<"/library/item/[itemId]">, "params" | "searchParams">) {
  const { itemId } = await params;
  const { remove } = await searchParams;
  // The panel ignores a value that isn't one of the item's own entries.
  return <ItemPanelView itemId={itemId} remove={typeof remove === "string" ? remove : null} />;
}
