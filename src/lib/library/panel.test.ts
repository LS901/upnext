import { describe, expect, test } from "vitest";
import { itemPanel } from "./panel";
import { emptyView, item, queuedSeason, season, series, show } from "./view-fixtures";
import type { LibraryView } from "./queries";

const withGroups = (groups: LibraryView["groups"], upNext: Partial<LibraryView["upNext"]> = {}): LibraryView => ({
  ...emptyView(),
  upNext: { ...emptyView().upNext, ...upNext },
  groups,
});

describe("itemPanel", () => {
  test("a show lists every season entry by number, queued ones too", () => {
    const view = withGroups(
      [{ status: "finished", label: "Finished", rows: [show("Harbour Lights", [season(1, { status: "finished" })])] }],
      { show: [queuedSeason("Harbour Lights", 3), queuedSeason("Harbour Lights", 2)] },
    );
    const panel = itemPanel(view, "Harbour Lights")!;
    expect(panel.entries.map((e) => [e.label, e.status, e.again])).toEqual([
      ["Season 1", "finished", "Watched again"],
      ["Season 2", "backlog", "Watched again"],
      ["Season 3", "backlog", "Watched again"],
    ]);
    expect(panel.mediaType).toBe("show");
    expect(panel.manual).toBe(false);
  });

  test("a show with only queued seasons has no progress", () => {
    const panel = itemPanel(withGroups([], { show: [queuedSeason("Quiet Coast", 1)] }), "Quiet Coast")!;
    expect(panel.progress).toBeNull();
    expect(panel.counting).toBeNull();
    expect(panel.entries).toHaveLength(1);
  });

  test("a show with a ShowRow carries progress and counting", () => {
    const row = show("Mist", [season(1)], {
      progress: { finished: 2, total: 4 },
      allSeasons: [
        { seasonId: "x1", number: 1, label: "Season 1 · 8 episodes", excluded: false },
        { seasonId: "x2", number: 2, label: "Season 2 · 8 episodes", excluded: true },
      ],
    });
    const panel = itemPanel(withGroups([{ status: "in_progress", label: "In progress", rows: [row] }]), "Mist")!;
    expect(panel.progress).toEqual({ done: 2, total: 4, label: "2 of 4 seasons finished" });
    expect(panel.counting).toEqual({
      kind: "season",
      ownerId: "Mist",
      items: [
        { id: "x1", label: "Season 1 · 8 episodes", counted: true },
        { id: "x2", label: "Season 2 · 8 episodes", counted: false },
      ],
    });
  });

  test("a show whose progress total is 0 has none", () => {
    const row = show("Mist", [season(1)], { progress: { finished: 0, total: 0 } });
    expect(itemPanel(withGroups([{ status: "in_progress", label: "x", rows: [row] }]), "Mist")!.progress).toBeNull();
  });

  test("a book with both versions labels Print and Audiobook", () => {
    const print = item("b1", { mediaType: "book", version: "print", pages: 320, title: "The Lantern Tide", status: "finished", entryId: "p" });
    const audio = item("b1", { mediaType: "book", version: "audio", minutes: 680, title: "The Lantern Tide", status: "in_progress", entryId: "a" });
    const panel = itemPanel(
      withGroups([
        { status: "in_progress", label: "In progress", rows: [audio] },
        { status: "finished", label: "Finished", rows: [print] },
      ]),
      "b1",
    )!;
    expect(panel.entries.map((e) => [e.label, e.again])).toEqual([["Print", "Read again"], ["Audiobook", "Listened again"]]);
    expect(panel.entries.map((e) => e.version)).toEqual(["print", "audio"]);
    expect(panel.length).toBe("320 pages · 11 h 20 min");
  });

  test("an audiobook entry carries its narrators; print and seasons carry none", () => {
    const print = item("b1", { mediaType: "book", version: "print", entryId: "p" });
    const audio = item("b1", { mediaType: "book", version: "audio", entryId: "a", narrators: "Invented Voice, Second Voice" });
    const panel = itemPanel(withGroups([], { book: [print, audio] }), "b1")!;
    expect(panel.entries.map((e) => [e.version, e.narrators])).toEqual([
      ["print", null],
      ["audio", "Invented Voice, Second Voice"],
    ]);
    expect(itemPanel(withGroups([], { show: [queuedSeason("Mist", 1)] }), "Mist")!.entries[0].narrators).toBeNull();
  });

  test("a single version is labelled only when audio", () => {
    const audio = item("b1", { mediaType: "book", version: "audio", minutes: 60 });
    expect(itemPanel(withGroups([], { book: [audio] }), "b1")!.entries[0].label).toBe("Audiobook");
    const print = item("b2", { mediaType: "book", version: "print" });
    expect(itemPanel(withGroups([], { book: [print] }), "b2")!.entries[0].label).toBeNull();
  });

  test("a book in a series carries the series progress and counting", () => {
    const b = { ...item("b1", { mediaType: "book", version: "print", status: "finished" }), position: "1" };
    const s = series("sr", [b], { progress: { read: 3, total: 7 }, allBooks: [{ itemId: "b1", label: "#1 One", excluded: false }] });
    const panel = itemPanel(withGroups([{ status: "finished", label: "Finished", rows: [s] }]), "b1")!;
    expect(panel.progress).toEqual({ done: 3, total: 7, label: "3 of 7 read" });
    expect(panel.counting).toEqual({ kind: "book", ownerId: "sr", items: [{ id: "b1", label: "#1 One", counted: true }] });
  });

  test("an unknown item id is null", () => {
    expect(itemPanel(emptyView(), "nope")).toBeNull();
  });

  test("an own entry is manual with its length note as length", () => {
    const own = item("o1", { mediaType: "other", providerName: "manual", lengthNote: "24 episodes", startedAt: "2026-11-12T10:00:00Z" });
    const panel = itemPanel(withGroups([], { other: [own] }), "o1")!;
    expect(panel).toMatchObject({ manual: true, length: "24 episodes", mediaType: "other", progress: null, counting: null });
    expect(panel.entries[0]).toMatchObject({ startedAt: "2026-11-12T10:00:00Z", again: "Done again", label: null });
  });
});
