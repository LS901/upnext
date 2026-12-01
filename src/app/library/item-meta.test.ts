import { expect, test } from "vitest";
import type { ItemRow } from "@/lib/library/queries";
import { itemMeta } from "./rows";

const base: ItemRow = {
  kind: "item",
  entryId: "e1",
  itemId: "i1",
  startedAt: null,
  genres: [],
  status: "backlog",
  playCount: 0,
  mediaType: "other",
  version: null,
  title: "Invented Thing",
  imageUrl: null,
  minutes: null,
  pages: null,
  narrators: null,
  lengthNote: "24 episodes",
  providerName: "manual",
  score: 87,
  scoreCount: 120,
};

test.each([
  ["show", "TV"],
  ["movie", "Movie"],
  ["game", "Game"],
  ["other", "Other"],
] as const)("an own %s shows its type and the length the user typed, no time or score", (mediaType, label) => {
  expect(itemMeta({ ...base, mediaType })).toBe(`${label} · 24 episodes`);
});

test("an own book shows its type and length note, no pages or score", () => {
  expect(itemMeta({ ...base, mediaType: "book", version: "print", pages: 300 })).toBe("Book · 24 episodes");
});

test("an own entry with no length note is just its type", () => {
  expect(itemMeta({ ...base, mediaType: "show", lengthNote: null })).toBe("TV");
  expect(itemMeta({ ...base, lengthNote: null })).toBe("Other");
});

test("a catalogue movie still shows its time to finish", () => {
  expect(itemMeta({ ...base, mediaType: "movie", providerName: "tmdb", lengthNote: null, minutes: 120 })).toContain(
    "Time to finish",
  );
});
