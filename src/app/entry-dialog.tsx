"use client";

import { useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/**
 * The entry panel over the page an in-app link opened it from (the root
 * `@modal` slot). The URL is the panel's own, so closing it (Esc, the overlay
 * or the close button) goes back in history, which empties the slot and
 * unmounts the dialog; it stays open until the route changes. The panel's
 * title, rendered with `EntryDialogTitle`, names it. Full screen on phones;
 * from `sm` a centred box that scrolls.
 */
export function EntryDialog({ children }: { children: ReactNode }) {
  const router = useRouter();
  // Radix returns focus only to a DialogTrigger, and the link that opened this
  // isn't one, so remember it and return focus there ourselves on close.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) router.back();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          // Runs before focus moves in, so this is still the link that was clicked.
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
        }}
        className="top-0 left-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 content-start overflow-y-auto overscroll-contain rounded-none pt-16 ring-0 sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:ring-1"
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The panel's title inside the dialog: an h2 that names it. Radix gives it a
 * fresh id per dialog, so a hidden earlier dialog (Next keeps one for Back)
 * never lends its title to a new one.
 */
export function EntryDialogTitle({ className, children }: { className?: string; children: ReactNode }) {
  return <DialogTitle className={className}>{children}</DialogTitle>;
}
