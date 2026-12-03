"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EyeOff } from "lucide-react";
import { SubmitButton } from "@/app/library/submit-button";
import { cn } from "@/lib/utils";
import { setSuggestionHidden } from "./suggestion-actions";

/** The provider fields a recommendation card posts: nothing about the user (INV-006). */
export type Suggestion = { provider: string; mediaType: string; providerId: string; title: string };

const keyOf = (s: Suggestion) => `${s.provider}:${s.mediaType}:${s.providerId}`;

type RowCtx = {
  /** Cards dismissed here, shrinking out before the refreshed row drops them. */
  hidden: ReadonlySet<string>;
  /** Something was dismissed or restored in this row, so cards that arrive now slide in. */
  moving: boolean;
  /** The card an Undo is bringing back: it takes focus when it arrives. */
  restoring: string | null;
  dismiss: (s: Suggestion, item: HTMLElement | null) => void;
  arrived: (key: string) => void;
  /** A card left the row (the refresh dropped it): it is no longer pending removal. */
  left: (key: string) => void;
};

const RowContext = createContext<RowCtx | null>(null);

function Fields({ suggestion: s, hidden }: { suggestion: Suggestion; hidden: "1" | "0" }) {
  return (
    <>
      <input type="hidden" name="provider" value={s.provider} />
      <input type="hidden" name="mediaType" value={s.mediaType} />
      <input type="hidden" name="providerId" value={s.providerId} />
      <input type="hidden" name="hidden" value={hidden} />
    </>
  );
}

/** The dismiss button inside every card; focus moves between these. */
const DISMISS_BUTTON = "form[data-dismiss] button";

/**
 * One recommendation row that flows: Not interested shrinks a card out at
 * once, the rest slide along, and the action's refresh brings the next title
 * in the pool in at the end. Under the heading, "{title} hidden" and an Undo
 * for the last one; Undo puts it back in its place. Focus moves to the card
 * that slid into the gap (or the one before it, or Undo), and after an Undo to
 * the card that came back, so a keyboard user never lands on the page body.
 * `heading` is the row's heading; `children` its list of cards.
 */
export function DismissRow({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [last, setLast] = useState<Suggestion | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const undoRef = useRef<HTMLFormElement | null>(null);
  // Where focus goes once a dismissal has rendered: a card's button, or Undo.
  const focusNext = useRef<HTMLElement | "undo" | null>(null);

  const left = useCallback((key: string) => {
    setHidden((h) => {
      if (!h.has(key)) return h;
      const next = new Set(h);
      next.delete(key);
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    (target === "undo" ? undoRef.current?.querySelector("button") : target)?.focus();
  }, [hidden]);

  const ctx: RowCtx = {
    hidden,
    moving,
    restoring,
    dismiss: (s, item) => {
      // The card after it slides into its place; at the end, the one before; else Undo.
      // Cards already on their way out (inert) are skipped.
      const neighbour = (step: "nextElementSibling" | "previousElementSibling") => {
        for (let el = item?.[step]; el; el = el[step]) {
          if (el.hasAttribute("inert")) continue;
          return el.querySelector<HTMLElement>(DISMISS_BUTTON);
        }
        return null;
      };
      focusNext.current = neighbour("nextElementSibling") ?? neighbour("previousElementSibling") ?? "undo";
      setHidden((h) => new Set(h).add(keyOf(s)));
      setLast(s);
      setRestoring(null);
      setMoving(true);
    },
    arrived: (key) => {
      if (key !== restoring) return;
      setRestoring(null);
      setLast(null);
    },
    left,
  };

  return (
    <RowContext value={ctx}>
      <div className="flex flex-col gap-1">
        {heading}
        {/*
          The status is always in the page, so screen readers announce each
          dismissal, and its line's height is kept, so the cards never jump
          down when it fills.
        */}
        <div className="flex min-h-6 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <p role="status" className="[overflow-wrap:anywhere]">
            {last ? `${last.title} hidden` : ""}
          </p>
          {last && (
            <form
              ref={undoRef}
              action={setSuggestionHidden}
              onSubmit={() => {
                setHidden((h) => {
                  const next = new Set(h);
                  next.delete(keyOf(last));
                  return next;
                });
                setRestoring(keyOf(last));
                setMoving(true);
              }}
            >
              <Fields suggestion={last} hidden="0" />
              {/* Stays (and stays focused) until the card is back: then the card takes focus. */}
              <SubmitButton
                variant="ghost"
                size="sm"
                label={`Undo hiding ${last.title}`}
                className="h-6 px-2 text-foreground underline underline-offset-2 lg:h-6"
              >
                Undo
              </SubmitButton>
            </form>
          )}
        </div>
      </div>
      {children}
    </RowContext>
  );
}

/**
 * A recommendation card's list item. Dismissed, it shrinks to nothing (inert,
 * out of the accessibility tree) until the refreshed row drops it. A card that
 * arrives after a dismissal or an Undo slides in; one an Undo brought back
 * takes focus.
 */
export function Dismissable({ suggestion, className, children }: { suggestion: Suggestion; className?: string; children: ReactNode }) {
  const ctx = useContext(RowContext);
  const key = keyOf(suggestion);
  const gone = ctx?.hidden.has(key) ?? false;
  const [arriving] = useState(() => ctx?.moving ?? false);
  const ref = useRef<HTMLLIElement>(null);

  const restoring = ctx?.restoring === key;
  const arrived = ctx?.arrived;
  const left = ctx?.left;
  // Once the refreshed row drops this card, it is no longer waiting to go.
  useEffect(() => () => left?.(key), [left, key]);
  useEffect(() => {
    if (!restoring || !arrived) return;
    ref.current?.querySelector<HTMLElement>(DISMISS_BUTTON)?.focus();
    arrived(key);
  }, [restoring, arrived, key]);

  return (
    <li
      ref={ref}
      inert={gone}
      aria-hidden={gone || undefined}
      className={cn(
        className,
        "transition-[width,margin,opacity] duration-200 motion-reduce:transition-none",
        arriving && "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-300",
        // Only the item narrows and clips; the card inside keeps its width, so
        // it never reflows (and stretches the row) on its way out. The row's
        // gap is gap-3: the negative margin closes it as the card goes.
        gone && "-mr-3 w-0 overflow-hidden opacity-0",
      )}
    >
      <div className={cn(className, "h-full")}>{children}</div>
    </li>
  );
}

/** The card's Not interested button: an icon in its corner, named for the title. Render it last in the card. */
export function DismissButton({ suggestion }: { suggestion: Suggestion }) {
  const ctx = useContext(RowContext);
  return (
    <form
      data-dismiss=""
      action={setSuggestionHidden}
      onSubmit={(e) => ctx?.dismiss(suggestion, e.currentTarget.closest("li"))}
      title="Not interested"
      className="absolute top-1 right-1"
    >
      <Fields suggestion={suggestion} hidden="1" />
      <SubmitButton variant="ghost" size="icon" label={`Not interested in ${suggestion.title}`}>
        <EyeOff aria-hidden="true" className="text-muted-foreground" />
      </SubmitButton>
    </form>
  );
}
