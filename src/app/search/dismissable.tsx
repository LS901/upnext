"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { EyeOff } from "lucide-react";
import { SubmitButton } from "@/app/library/submit-button";
import { setSuggestionHidden } from "./suggestion-actions";

/** The provider fields a recommendation card posts: nothing about the user (INV-006). */
export type Suggestion = { provider: string; mediaType: string; providerId: string; title: string };

type Ctx = {
  suggestion: Suggestion;
  action: (formData: FormData) => void;
  onSubmit: () => void;
  focusRef: RefObject<HTMLFormElement | null>;
};

const DismissContext = createContext<Ctx | null>(null);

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

/**
 * A recommendation card that can be dismissed ("Not interested"). Once it is,
 * the card's slot shows "Hidden from suggestions" and an Undo, so the row
 * doesn't move under the user; the next visit fills the row from further down
 * the list. The card's server-rendered content is `children`, with a
 * DismissButton somewhere inside it. Focus moves to Undo after a dismissal and
 * back to Not interested after an Undo, so a keyboard user keeps their place.
 */
export function Dismissable({ suggestion, children }: { suggestion: Suggestion; children: ReactNode }) {
  const [state, action, pending] = useActionState(setSuggestionHidden, { hidden: false });
  // Show what was asked for while it saves; the saved state once it has.
  const [asked, setAsked] = useState<boolean | null>(null);
  const hidden = pending && asked !== null ? asked : state.hidden;

  const focusRef = useRef<HTMLFormElement | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    focusRef.current?.querySelector("button")?.focus();
  }, [hidden]);

  if (hidden) {
    return (
      <div className="flex h-full min-h-36 flex-col items-start justify-center gap-3 rounded-lg border border-dashed border-input px-4 py-4">
        <p role="status" className="text-sm text-muted-foreground">
          Hidden from suggestions
        </p>
        <form
          ref={focusRef}
          action={action}
          onSubmit={() => {
            moved.current = true;
            setAsked(false);
          }}
        >
          <Fields suggestion={suggestion} hidden="0" />
          {/* Named for its title, so several Undos in a row tell apart. */}
          <SubmitButton variant="secondary" label={`Undo hiding ${suggestion.title}`}>
            Undo
          </SubmitButton>
        </form>
      </div>
    );
  }

  return (
    <DismissContext
      value={{
        suggestion,
        action,
        focusRef,
        onSubmit: () => {
          moved.current = true;
          setAsked(true);
        },
      }}
    >
      {children}
    </DismissContext>
  );
}

/**
 * The card's Not interested button: an icon in its corner, named for the
 * title, with the same words as a tooltip. Render it after the card's content,
 * so keyboard users reach the title and Add first.
 */
export function DismissButton() {
  const ctx = useContext(DismissContext);
  if (!ctx) return null;
  const { suggestion, action, onSubmit, focusRef } = ctx;
  return (
    <form ref={focusRef} action={action} onSubmit={onSubmit} title="Not interested" className="absolute top-1 right-1">
      <Fields suggestion={suggestion} hidden="1" />
      <SubmitButton variant="ghost" size="icon" label={`Not interested in ${suggestion.title}`}>
        <EyeOff aria-hidden="true" className="text-muted-foreground" />
      </SubmitButton>
    </form>
  );
}
