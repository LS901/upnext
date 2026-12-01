"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Puts focus on the page's h1 when the page's URL changes under it with
 * nothing focused: after Remove in the entry dialog the URL becomes
 * `/library?type=...` (or plain `/library`) and the button that held focus is
 * gone, so focus would drop to <body>. Waits a beat so the closing dialog has
 * finished with focus first, and leaves it alone if anything holds it (a
 * clicked tab keeps its focus). Does nothing for the URL it first rendered
 * with, so a page load keeps its natural focus (and a link's opener stays the
 * link). Remembers the last URL, so Strict Mode's repeat effect is harmless.
 * Renders nothing.
 */
export function FocusHeading({ target }: { target: string }) {
  const key = `${usePathname()}?${useSearchParams().toString()}`;
  const prev = useRef(key);
  useEffect(() => {
    if (prev.current === key) return;
    prev.current = key;
    const id = window.setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      document.getElementById(target)?.focus({ preventScroll: true });
    }, 150);
    return () => window.clearTimeout(id);
  }, [target, key]);
  return null;
}
