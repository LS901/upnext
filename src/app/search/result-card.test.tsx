import { expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SearchResult } from "@/lib/providers/types";

// Server actions (and the server-only modules behind them) stay out of jsdom,
// as Next sends a client only references to them. Add posts to this stand-in,
// which holds until the test lets it finish.
const actions = vi.hoisted(() => {
  let finish: () => void = () => {};
  return {
    addItem: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    finish: () => finish(),
  };
});
vi.mock("./actions", () => ({ addItem: actions.addItem }));
// The card's Not interested button (a client component) imports this one.
vi.mock("./suggestion-actions", () => ({ setSuggestionHidden: vi.fn() }));

const { ResultCard } = await import("./result-card");

const movie: SearchResult = {
  provider: "tmdb",
  providerId: "9001",
  mediaType: "movie",
  title: "Invented Lantern",
  year: 2019,
  imageUrl: null,
};

test("Add says it's adding the moment it's clicked, and a second click sends nothing", async () => {
  render(
    <ul>
      <ResultCard result={movie} owned={false} versions={new Set()} state={{ q: "lantern", exclude: [] }} />
    </ul>,
  );
  const card = screen.getByRole("listitem");
  const add = within(card).getByRole("button", { name: "Add" }) as HTMLButtonElement;
  // A plain submit button in a form, so Add works before hydration too.
  expect(add.type).toBe("submit");
  expect(add.closest("form")).not.toBeNull();

  fireEvent.click(add);
  const adding = await within(card).findByRole("button", { name: "Adding…" });
  expect(adding.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(adding);
  expect(actions.addItem).toHaveBeenCalledOnce();

  await act(async () => actions.finish());
  await waitFor(() => expect(within(card).getByRole("button", { name: "Add" }).getAttribute("aria-disabled")).toBe("false"));
  // The second click wasn't queued for later either.
  expect(actions.addItem).toHaveBeenCalledOnce();
});
