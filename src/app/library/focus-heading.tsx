"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Puts focus on the page's h1 when the tab changes under it with nothing
 * focused: after Remove in the entry dialog the page's URL becomes
 * `/library?type=...` and the button that held focus is gone, so focus would
 * drop to <body>. Waits a beat so the closing dialog has finished with focus
 * first, and leaves it alone if anything holds it (a clicked tab keeps its
 * focus). Does nothing on the first render, so a page load keeps its natural
 * focus (and a link's opener stays the link). Renders nothing.
 */
export function FocusHeading({ target }: { target: string }) {
  const type = useSearchParams().get("type");
  const rendered = useRef(false);
  useEffect(() => {
    if (!rendered.current) {
      rendered.current = true;
      return;
    }
    const id = window.setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      document.getElementById(target)?.focus({ preventScroll: true });
    }, 150);
    return () => window.clearTimeout(id);
  }, [target, type]);
  return null;
}
