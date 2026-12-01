"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";

// The last link clicked while no dialog was open. Safari and Firefox don't
// focus a link on a mouse click, so when the dialog opens, focus can't tell
// which link opened it; this can.
let lastClickedLink: HTMLElement | null = null;

/**
 * Remembers the link each click lands on. Rendered by the `@modal` slot while
 * it shows no dialog (`default`, `page` and the catch-all), which is whenever
 * a click could open one. Renders nothing.
 */
export function OpenerTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element) lastClickedLink = event.target.closest("a");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

/**
 * The entry panel over the page an in-app link opened it from (the root
 * `@modal` slot). The URL is the panel's own, so closing it (Esc, the overlay
 * or the close button) goes back in history, which empties the slot and
 * unmounts the dialog; it stays open until the route changes. The panel's
 * title, rendered with `EntryDialogTitle`, names it. Full screen on phones;
 * from `sm` a centred box. It scrolls, with the close button kept in view.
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
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          // Runs before focus moves in. A link focused by its click (Chromium)
          // is the opener; otherwise fall back to the link the click landed on.
          const active = document.activeElement;
          opener.current = active instanceof HTMLElement && active !== document.body ? active : lastClickedLink;
          lastClickedLink = null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current?.isConnected) opener.current.focus();
        }}
        className="top-0 left-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 content-start overflow-y-auto overscroll-contain rounded-none ring-0 sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:ring-1"
      >
        {/* First, and sticky, so it stays in reach while the panel scrolls under it. */}
        <DialogClose asChild>
          <Button variant="ghost" size="icon" className="sticky top-0 z-10 justify-self-end bg-popover">
            <XIcon aria-hidden="true" />
            <span className="sr-only">Close</span>
          </Button>
        </DialogClose>
        {children}
        {/* INV-007: the credits stay reachable with the dialog open. */}
        <p className="border-t pt-4 text-sm text-muted-foreground">
          <Link href="/credits" className="inline-flex min-h-11 items-center text-accent-text underline">
            Credits
          </Link>
        </p>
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
