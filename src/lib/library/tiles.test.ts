import { describe, expect, test } from "vitest";
import { libraryTiles } from "./tiles";
import { emptyView, item, queuedSeason, season, series, show } from "./view-fixtures";
import type { LibraryView } from "./queries";

const withGroups = (groups: LibraryView["groups"], upNext: Partial<LibraryView["upNext"]> = {}): LibraryView => ({
  ...emptyView(),
  upNext: { ...emptyView().upNext, ...upNext },
  groups,
});

describe("libraryTiles", () => {
  test("one tile per show, gathering queued and started seasons", () => {
    const view = withGroups(
      [{ status: "in_progress", label: "In progress", rows: [show("Harbour Lights", [season(2)])] }],
      { show: [queuedSeason("Harbour Lights", 3)] },
    );
    const tiles = libraryTiles(view);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ itemId: "Harbour Lights", mediaType: "show", status: "in_progress", inProgress: true, caption: "2 seasons" });
  });

  test("a show with only queued seasons", () => {
    const view = withGroups([], { show: [queuedSeason("Quiet Coast", 1), queuedSeason("Quiet Coast", 2)] });
    const tiles = libraryTiles(view);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ title: "Quiet Coast", status: "backlog", inProgress: false, caption: "2 seasons" });
  });

  test("one tracked season is named", () => {
    const view = withGroups([{ status: "finished", label: "Finished", rows: [show("Quiet Coast", [season(2, { status: "finished" })])] }]);
    expect(libraryTiles(view)[0].caption).toBe("Season 2");
  });

  test("a book's print and audio entries make one tile", () => {
    const print = item("b1", { mediaType: "book", version: "print", title: "The Lantern Tide", status: "finished", entryId: "p" });
    const audio = item("b1", { mediaType: "book", version: "audio", title: "The Lantern Tide", status: "in_progress", entryId: "a" });
    const tiles = libraryTiles(
      withGroups([
        { status: "in_progress", label: "In progress", rows: [audio] },
        { status: "finished", label: "Finished", rows: [print] },
      ]),
    );
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ caption: "Print and audiobook", status: "in_progress" });
  });

  test("an audiobook alone is captioned and a print book is not", () => {
    const tiles = libraryTiles(
      withGroups([], {
        book: [item("b1", { mediaType: "book", version: "audio", title: "A" }), item("b2", { mediaType: "book", version: "print", title: "B" })],
      }),
    );
    expect(tiles.map((t) => t.caption)).toEqual(["Audiobook", null]);
  });

  test("books in a series are their own tiles", () => {
    const b = (id: string) => ({ ...item(id, { mediaType: "book", version: "print", status: "finished" }), position: "1" });
    const tiles = libraryTiles(withGroups([{ status: "finished", label: "Finished", rows: [series("s", [b("b1"), b("b2")])] }]));
    expect(tiles.map((t) => t.itemId).sort()).toEqual(["b1", "b2"]);
  });

  test("In progress tiles come first, then the rest by title", () => {
    const view = withGroups(
      [
        { status: "in_progress", label: "In progress", rows: [item("z", { title: "Zed", status: "in_progress" })] },
        { status: "finished", label: "Finished", rows: [item("b", { title: "Bravo", status: "finished" })] },
      ],
      { movie: [item("a", { title: "Alpha" })] },
    );
    expect(libraryTiles(view).map((t) => t.title)).toEqual(["Zed", "Alpha", "Bravo"]);
  });

  test("the tile's status is the most active one", () => {
    const view = withGroups([
      { status: "paused", label: "Paused", rows: [show("Mist", [season(1, { status: "paused" })])] },
      { status: "finished", label: "Finished", rows: [show("Mist", [season(2, { status: "finished" })])] },
    ]);
    expect(libraryTiles(view)[0].status).toBe("paused");
  });

  test("an own TV entry is a show tile", () => {
    const own = item("own1", { mediaType: "show", providerName: "manual", title: "My Serial" });
    const tiles = libraryTiles(withGroups([], { show: [queuedSeason("Quiet Coast", 1), own] }));
    expect(tiles).toHaveLength(2);
    expect(tiles.find((t) => t.itemId === "own1")).toMatchObject({ mediaType: "show", caption: null, title: "My Serial" });
  });
});
