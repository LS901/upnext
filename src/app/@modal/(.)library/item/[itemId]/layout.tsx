import type { ReactNode } from "react";
import { EntryDialog } from "@/app/entry-dialog";

// The dialog lives in a layout, not the page, so it stays mounted while the page
// changes under it (the Remove step is `?remove=`): it keeps its focus trap and
// still knows which link opened it.
export default function EntryDialogLayout({ children }: { children: ReactNode }) {
  return <EntryDialog>{children}</EntryDialog>;
}
