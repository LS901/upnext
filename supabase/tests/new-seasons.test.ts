// New seasons reads only the caller's entries (INV-001); adding is idempotent (INV-008);
// skipping writes only the caller's exclusion.
import { randomInt } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { getNewSeasons } from "../../src/lib/library/dashboard";
import { excludeSeason } from "../../src/lib/library/exclusions";
import { addSeasonEntry } from "../../src/lib/library/queries";
import { adminClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

vi.mock("server-only", () => ({}));

const invented = () => String(randomInt(10_000_000, 99_999_999));
const TODAY = "2026-12-03";
const day = (offset: number) => new Date(Date.parse(TODAY) + offset * 86_400_000).toISOString().slice(0, 10);

describe("New seasons", () => {
  let a: TestUser;
  let b: TestUser;
  const itemIds: string[] = [];
  let a1: string;
  let a2: string;
  let b2: string;

  beforeAll(async () => {
    const admin = adminClient();
    const { data: items, error } = await admin
      .from("items")
      .insert(
        ["Nova Harbour Chronicles", "Quill Meadow Tales"].map((title) => ({
          provider: "tmdb" as const,
          media_type: "show" as const,
          provider_id: invented(),
          title,
        })),
      )
      .select("id, title");
    if (error) throw error;
    for (const i of items) itemIds.push(i.id);
    const id = Object.fromEntries(items.map((i) => [i.title, i.id]));

    const { data: seasons, error: seasonError } = await admin
      .from("seasons")
      .insert([
        { show_id: id["Nova Harbour Chronicles"], season_number: 1, air_date: day(-200) },
        { show_id: id["Nova Harbour Chronicles"], season_number: 2, air_date: day(-10) },
        { show_id: id["Quill Meadow Tales"], season_number: 1, air_date: day(-200) },
        { show_id: id["Quill Meadow Tales"], season_number: 2, air_date: day(-10) },
      ])
      .select("id, show_id, season_number");
    if (seasonError) throw seasonError;
    const find = (title: string, n: number) =>
      seasons.find((s) => s.show_id === id[title] && s.season_number === n)!.id;
    a1 = find("Nova Harbour Chronicles", 1);
    a2 = find("Nova Harbour Chronicles", 2);
    b2 = find("Quill Meadow Tales", 2);

    a = await createTestUser("newseasons-a");
    b = await createTestUser("newseasons-b");
    for (const [user, seasonId] of [
      [a, a1],
      [b, find("Quill Meadow Tales", 1)],
    ] as const) {
      const { error: e } = await user.client
        .from("library_entries")
        .insert({ user_id: user.id, season_id: seasonId, status: "finished" });
      if (e) throw e;
    }
  });

  afterAll(async () => {
    await deleteTestUsers([a, b]);
    const admin = adminClient();
    await admin.from("seasons").delete().in("show_id", itemIds);
    await admin.from("items").delete().in("id", itemIds);
  });

  test("getNewSeasons reads only the caller's entries", async () => {
    const forA = await getNewSeasons(a.client, a.id, TODAY);
    expect(forA.map((s) => s.seasonId)).toEqual([a2]);
    expect(forA[0].showTitle).toBe("Nova Harbour Chronicles");
    expect(forA.map((s) => s.seasonId)).not.toContain(b2);
    const forB = await getNewSeasons(b.client, b.id, TODAY);
    expect(forB.map((s) => s.seasonId)).toEqual([b2]);
  });

  test("addSeasonEntry twice leaves one Up next entry", async () => {
    await addSeasonEntry(a.client, a.id, a2);
    await addSeasonEntry(a.client, a.id, a2);
    const { data, error } = await adminClient().from("library_entries").select("status, up_next_position").eq("user_id", a.id).eq("season_id", a2);
    if (error) throw error;
    expect(data).toHaveLength(1);
    expect(data[0].status).toBe("backlog");
    expect(data[0].up_next_position).not.toBeNull();
    // Added, so it is no longer "new" (it is the highest tracked now).
    expect(await getNewSeasons(a.client, a.id, TODAY)).toEqual([]);
  });

  test("excludeSeason writes only the caller's exclusion, and the season leaves the list", async () => {
    await excludeSeason(b.client, b.id, b2);
    await excludeSeason(b.client, b.id, b2);
    const { data, error } = await adminClient().from("progress_exclusions").select("user_id").eq("season_id", b2);
    if (error) throw error;
    expect(data.map((r) => r.user_id)).toEqual([b.id]);
    expect(await getNewSeasons(b.client, b.id, TODAY)).toEqual([]);
  });

  test("a purged followed show offers no new seasons", async () => {
    // The 150-day purge nulls season air dates; without a guard every higher season reads "Date not announced".
    const admin = adminClient();
    const { data: show, error } = await admin
      .from("items")
      .insert({
        provider: "tmdb" as const,
        media_type: "show" as const,
        provider_id: invented(),
        title: "Ember Quay Saga",
        provider_data_purged_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) throw error;
    itemIds.push(show.id);
    const { data: seasons, error: seasonError } = await admin
      .from("seasons")
      .insert([1, 2, 3].map((n) => ({ show_id: show.id, season_number: n, air_date: null })))
      .select("id, season_number");
    if (seasonError) throw seasonError;
    const c = await createTestUser("newseasons-c");
    try {
      const { error: e } = await c.client.from("library_entries").insert({
        user_id: c.id,
        season_id: seasons.find((s) => s.season_number === 1)!.id,
        status: "finished",
      });
      if (e) throw e;
      expect(await getNewSeasons(c.client, c.id, TODAY)).toEqual([]);
    } finally {
      await deleteTestUsers([c]);
    }
  });
});
