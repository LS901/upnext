// Typed own entries: a user's own item may be a Movie, TV, Game, Book or Other, and the
// retag RPC changes the type while keeping everything the user wrote (INV-003, INV-008,
// INV-010). A catalogue show still never gets an item-level entry. Written through the
// user's own client, so RLS applies (INV-001).
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { adminClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

type Type = "movie" | "show" | "game" | "book" | "other";

describe("typed own entries", () => {
  let owner: TestUser;
  let stranger: TestUser;
  const made: string[] = [];

  const makeItem = async (u: TestUser, type: Type, title: string) => {
    const { data, error } = await u.client
      .from("items")
      .insert({ provider: "manual", media_type: type, provider_id: randomUUID(), title, owner_id: u.id })
      .select("id")
      .single();
    if (error) throw error;
    made.push(data.id);
    return data.id;
  };
  const makeEntry = async (u: TestUser, itemId: string, type: Type, extra: Record<string, unknown> = {}) => {
    const { data, error } = await u.client
      .from("library_entries")
      .insert({ item_id: itemId, item_media_type: type, ...(type === "book" ? { book_version: "print" as const } : {}), ...extra })
      .select("id, up_next_position")
      .single();
    if (error) throw error;
    return data;
  };
  const entryRow = async (id: string) => {
    const { data, error } = await adminClient()
      .from("library_entries")
      .select("item_media_type, book_version, status, play_count, up_next_position")
      .eq("id", id)
      .single();
    if (error) throw error;
    return data;
  };
  const itemType = async (id: string) => {
    const { data, error } = await adminClient().from("items").select("media_type").eq("id", id).single();
    if (error) throw error;
    return data.media_type;
  };

  beforeAll(async () => {
    owner = await createTestUser("typed-owner");
    stranger = await createTestUser("typed-stranger");
  });

  afterEach(async () => {
    const admin = adminClient();
    await admin.from("library_entries").delete().eq("user_id", owner.id);
    await admin.from("library_entries").delete().eq("user_id", stranger.id);
    await admin.from("lists").delete().eq("user_id", owner.id);
    if (made.length) await admin.from("items").delete().in("id", made.splice(0));
  });

  afterAll(async () => {
    await deleteTestUsers([owner, stranger].filter(Boolean));
  });

  test("a user adds own Movie, TV, Game and Book entries", async () => {
    for (const type of ["movie", "show", "game", "book"] as const) {
      const id = await makeItem(owner, type, `Invented Own ${type}`);
      const entry = await makeEntry(owner, id, type);
      expect(entry.up_next_position).not.toBeNull();
      const row = await entryRow(entry.id);
      expect(row.item_media_type).toBe(type);
      expect(row.book_version).toBe(type === "book" ? "print" : null);
    }
  });

  test("a catalogue show can't get an item entry", async () => {
    const { data: show } = await adminClient().from("items").select("id").eq("title", "Harbour Lights").single();
    const { error } = await owner.client
      .from("library_entries")
      .insert({ item_id: show!.id, item_media_type: "show" });
    expect(error?.code).toBe("23514");
  });

  test("retag keeps the user's fields", async () => {
    const admin = adminClient();
    const id = await makeItem(owner, "other", "Invented Retag Keeper");
    const entry = await makeEntry(owner, id, "other", { status: "finished", play_count: 2 });
    const note = await owner.client.from("entry_notes").insert({ entry_id: entry.id, body: "Invented note" });
    expect(note.error).toBeNull();
    const { data: list, error: listError } = await owner.client.from("lists").insert({ name: "Invented list" }).select("id").single();
    expect(listError).toBeNull();
    const added = await owner.client.from("list_entries").insert({ list_id: list!.id, entry_id: entry.id, position: 1 });
    expect(added.error).toBeNull();

    const { error } = await owner.client.rpc("retag_manual_item", { p_item_id: id, p_media_type: "show" });
    expect(error).toBeNull();

    expect(await itemType(id)).toBe("show");
    expect(await entryRow(entry.id)).toMatchObject({ item_media_type: "show", status: "finished", play_count: 2 });
    const { data: n } = await admin.from("entry_notes").select("body").eq("entry_id", entry.id);
    expect(n).toEqual([{ body: "Invented note" }]);
    const { data: l } = await admin.from("list_entries").select("list_id").eq("entry_id", entry.id);
    expect(l).toEqual([{ list_id: list!.id }]);
  });

  const twoSeasons = async () => {
    const admin = adminClient();
    const { data: show } = await admin.from("items").select("id").eq("title", "Harbour Lights").single();
    const { data: seasons } = await admin
      .from("seasons")
      .select("id")
      .eq("show_id", show!.id)
      .order("season_number")
      .limit(2);
    return seasons!.map((s) => s.id);
  };
  const queueSeason = async (seasonId: string) => {
    const { data, error } = await owner.client
      .from("library_entries")
      .insert({ season_id: seasonId })
      .select("up_next_position")
      .single();
    expect(error).toBeNull();
    return data!.up_next_position!;
  };

  test("a new own TV entry queues after the queued seasons", async () => {
    const [a, b] = await twoSeasons();
    const seasonPositions = [await queueSeason(a), await queueSeason(b)];
    const id = await makeItem(owner, "show", "Invented Own Show");
    const entry = await makeEntry(owner, id, "show");
    expect(entry.up_next_position).toBeGreaterThan(Math.max(...seasonPositions));
  });

  test("a season added after an own TV entry queues below it", async () => {
    const [a] = await twoSeasons();
    const id = await makeItem(owner, "show", "Invented Own Show");
    const entry = await makeEntry(owner, id, "show");
    const seasonPosition = await queueSeason(a);
    expect(seasonPosition).toBeGreaterThan(entry.up_next_position!);
  });

  test("retag into TV goes after the queued seasons", async () => {
    const admin = adminClient();
    const { data: show } = await admin.from("items").select("id").eq("title", "Harbour Lights").single();
    const { data: seasons } = await admin
      .from("seasons")
      .select("id")
      .eq("show_id", show!.id)
      .order("season_number")
      .limit(2);
    const seasonPositions: number[] = [];
    for (const s of seasons!) {
      const { data, error } = await owner.client
        .from("library_entries")
        .insert({ season_id: s.id })
        .select("up_next_position")
        .single();
      expect(error).toBeNull();
      seasonPositions.push(data!.up_next_position!);
    }
    const id = await makeItem(owner, "other", "Invented Retag Queue");
    const entry = await makeEntry(owner, id, "other");
    const { error } = await owner.client.rpc("retag_manual_item", { p_item_id: id, p_media_type: "show" });
    expect(error).toBeNull();
    const row = await entryRow(entry.id);
    expect(row.up_next_position).toBeGreaterThan(Math.max(...seasonPositions));
  });

  test("retag to the same type keeps the queue place", async () => {
    const first = await makeItem(owner, "game", "Invented Same Type First");
    const firstEntry = await makeEntry(owner, first, "game");
    const second = await makeItem(owner, "game", "Invented Same Type Second");
    const secondEntry = await makeEntry(owner, second, "game");
    expect(secondEntry.up_next_position!).toBeGreaterThan(firstEntry.up_next_position!);

    const { error } = await owner.client.rpc("retag_manual_item", { p_item_id: first, p_media_type: "game" });
    expect(error).toBeNull();
    expect(await entryRow(firstEntry.id)).toMatchObject({ item_media_type: "game", up_next_position: firstEntry.up_next_position });
    expect(await itemType(first)).toBe("game");
  });

  test("retag to book sets print, retag away clears it", async () => {
    const id = await makeItem(owner, "other", "Invented Retag Book");
    const entry = await makeEntry(owner, id, "other");
    expect((await owner.client.rpc("retag_manual_item", { p_item_id: id, p_media_type: "book" })).error).toBeNull();
    expect(await entryRow(entry.id)).toMatchObject({ item_media_type: "book", book_version: "print" });
    expect((await owner.client.rpc("retag_manual_item", { p_item_id: id, p_media_type: "game" })).error).toBeNull();
    expect(await entryRow(entry.id)).toMatchObject({ item_media_type: "game", book_version: null });
    expect(await itemType(id)).toBe("game");
  });

  test("another user can't retag", async () => {
    const id = await makeItem(owner, "other", "Invented Not Yours");
    const entry = await makeEntry(owner, id, "other");
    const { error } = await stranger.client.rpc("retag_manual_item", { p_item_id: id, p_media_type: "movie" });
    expect(error).not.toBeNull();
    expect(await itemType(id)).toBe("other");
    expect(await entryRow(entry.id)).toMatchObject({ item_media_type: "other" });
  });

  test("retag of a catalogue item is refused", async () => {
    const { data: film } = await adminClient().from("items").select("id").eq("title", "Lanterns Over Kesh").single();
    await owner.client.from("library_entries").insert({ item_id: film!.id, item_media_type: "movie" });
    const { error } = await owner.client.rpc("retag_manual_item", { p_item_id: film!.id, p_media_type: "game" });
    expect(error).not.toBeNull();
    expect(await itemType(film!.id)).toBe("movie");
  });
});
