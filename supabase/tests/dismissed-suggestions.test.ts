// A user's dismissed suggestions ("Not interested" on a recommendation card):
// private to their owner, even while the library is public (INV-001, INV-002),
// and only a provider's id, never provider data (INV-007).
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { dismissedAmong } from "../../src/lib/recommendations/library";
import type { SearchResult } from "../../src/lib/providers/types";
import { adminClient, anonClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

vi.mock("server-only", () => ({}));

type Row = { provider: "tmdb" | "igdb" | "hardcover"; media_type: "movie" | "show" | "game" | "book"; provider_id: string };

const film: Row = { provider: "tmdb", media_type: "movie", provider_id: "7100001" };
const show: Row = { provider: "tmdb", media_type: "show", provider_id: "7100001" };
const game: Row = { provider: "igdb", media_type: "game", provider_id: "7100002" };
const book: Row = { provider: "hardcover", media_type: "book", provider_id: "7100003" };

const result = (r: Row): SearchResult => ({
  provider: r.provider,
  mediaType: r.media_type,
  providerId: r.provider_id,
  title: "Invented Suggestion",
  year: null,
  imageUrl: null,
});

describe("dismissed suggestions", () => {
  let owner: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    owner = await createTestUser("dismiss-owner");
    other = await createTestUser("dismiss-other");
  });

  afterEach(async () => {
    const admin = adminClient();
    await admin.from("dismissed_suggestions").delete().in("user_id", [owner.id, other.id]);
  });

  afterAll(async () => {
    await deleteTestUsers([owner, other].filter(Boolean));
  });

  test("a user dismisses, reads and restores their own suggestions", async () => {
    expect((await owner.client.from("dismissed_suggestions").insert([film, game, book])).error).toBeNull();
    // The same TMDB id as a show is a different title from the film.
    const keys = await dismissedAmong(owner.client, owner.id, [film, show, game, book].map(result));
    expect([...keys].sort()).toEqual(["hardcover:book:7100003", "igdb:game:7100002", "tmdb:movie:7100001"]);

    const restored = await owner.client
      .from("dismissed_suggestions")
      .delete()
      .eq("provider", "igdb")
      .eq("media_type", "game")
      .eq("provider_id", game.provider_id)
      .select();
    expect(restored.error).toBeNull();
    expect(restored.data).toHaveLength(1);
    expect([...(await dismissedAmong(owner.client, owner.id, [game].map(result)))]).toEqual([]);
  });

  test("dismissedAmong with no suggestions asks nothing and finds nothing", async () => {
    expect(await dismissedAmong(owner.client, owner.id, [])).toEqual(new Set());
  });

  test("dismissals are private: a second user and anon see none, even with a public library", async () => {
    expect((await owner.client.from("dismissed_suggestions").insert(film)).error).toBeNull();
    await adminClient().from("profiles").update({ library_private: false }).eq("id", owner.id);

    const seenByOther = await other.client.from("dismissed_suggestions").select("*").eq("user_id", owner.id);
    expect(seenByOther.error).toBeNull();
    expect(seenByOther.data).toEqual([]);
    expect(await dismissedAmong(other.client, owner.id, [result(film)])).toEqual(new Set());

    const seenByAnon = await anonClient().from("dismissed_suggestions").select("*").eq("user_id", owner.id);
    expect(seenByAnon.data ?? []).toEqual([]);
  });

  test("another user's dismissals never count as yours", async () => {
    expect((await other.client.from("dismissed_suggestions").insert(film)).error).toBeNull();
    expect(await dismissedAmong(owner.client, owner.id, [result(film)])).toEqual(new Set());
  });

  test("nobody writes another user's dismissals, and anon writes none", async () => {
    const forOwner = await other.client.from("dismissed_suggestions").insert({ user_id: owner.id, ...film });
    expect(forOwner.error?.code).toBe("42501");

    expect((await owner.client.from("dismissed_suggestions").insert(film)).error).toBeNull();
    const deleted = await other.client.from("dismissed_suggestions").delete().eq("user_id", owner.id).select();
    expect(deleted.data ?? []).toEqual([]);
    expect(await dismissedAmong(owner.client, owner.id, [result(film)])).toEqual(new Set(["tmdb:movie:7100001"]));

    const anon = await anonClient().from("dismissed_suggestions").insert({ user_id: owner.id, ...game });
    expect(anon.error).not.toBeNull();
  });

  test("a dismissal is a provider's own type and a numeric id, once", async () => {
    const dismiss = (row: Record<string, string>) => owner.client.from("dismissed_suggestions").insert(row as Row);
    expect((await dismiss({ ...film, provider_id: "" })).error?.code).toBe("23514");
    expect((await dismiss({ ...film, provider_id: "12a" })).error?.code).toBe("23514");
    expect((await dismiss({ ...film, provider_id: "1".repeat(13) })).error?.code).toBe("23514");
    expect((await dismiss({ provider: "manual", media_type: "other", provider_id: "1" })).error?.code).toBe("23514");
    expect((await dismiss({ provider: "tmdb", media_type: "game", provider_id: "1" })).error?.code).toBe("23514");
    expect((await dismiss({ provider: "igdb", media_type: "movie", provider_id: "1" })).error?.code).toBe("23514");
    expect((await dismiss({ provider: "hardcover", media_type: "show", provider_id: "1" })).error?.code).toBe("23514");
    expect((await dismiss({ ...film })).error).toBeNull();
    expect((await dismiss({ ...film })).error?.code).toBe("23505");
  });

  test("deleting the user deletes their dismissals", async () => {
    const gone = await createTestUser("dismiss-gone");
    expect((await gone.client.from("dismissed_suggestions").insert(film)).error).toBeNull();
    await deleteTestUsers([gone]);
    const { data } = await adminClient().from("dismissed_suggestions").select("*").eq("user_id", gone.id);
    expect(data).toEqual([]);
  });
});
