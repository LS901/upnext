import { OpenerTracker } from "@/app/entry-dialog";

/** No dialog unless an in-app link opened the entry panel (`(.)library/item/[itemId]`). */
export default function ModalDefault() {
  return <OpenerTracker />;
}
