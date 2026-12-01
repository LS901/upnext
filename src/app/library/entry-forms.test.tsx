import { expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("server-only", () => ({}));
vi.mock("./actions", () => ({ removeEntry: vi.fn(), retagEntry: vi.fn(), saveNote: vi.fn(), setStatus: vi.fn() }));
vi.mock("../lists/actions", () => ({ addToList: vi.fn() }));

const { RetagForm } = await import("./entry-forms");

test("each Type select is labelled by its own label, even with an earlier panel's form still in the page", () => {
  // A dialog over a panel page, or a hidden earlier dialog, can leave two forms in one document.
  render(
    <>
      <RetagForm itemId="11111111-1111-4111-8111-111111111111" mediaType="other" />
      <RetagForm itemId="22222222-2222-4222-8222-222222222222" mediaType="show" />
    </>,
  );
  const selects = screen.getAllByLabelText("Type") as HTMLSelectElement[];
  expect(selects.map((s) => s.value)).toEqual(["other", "show"]);
  expect(new Set(selects.map((s) => s.id)).size).toBe(2);
});
