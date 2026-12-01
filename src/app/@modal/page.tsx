import { OpenerTracker } from "@/app/entry-dialog";

/** Landing on `/` (Home) closes the entry dialog: the catch-all below never matches the root. */
export default function ModalHome() {
  return <OpenerTracker />;
}
