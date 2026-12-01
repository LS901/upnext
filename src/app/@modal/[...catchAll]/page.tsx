import { OpenerTracker } from "@/app/entry-dialog";

/**
 * Any other navigation closes the entry dialog. A slot keeps its last page on a
 * client-side navigation that it has no match for, so every other URL matches
 * this page, which shows no dialog (Next's parallel routes guide, "Closing the modal").
 */
export default function ModalCatchAll() {
  return <OpenerTracker />;
}
