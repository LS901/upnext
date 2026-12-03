// A user's streaming services (country and provider ids) are theirs alone
// (INV-001, INV-002), even while their library is public.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { anonClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

describe("user_watch_services", () => {
  let owner: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    owner = await createTestUser("watch-owner");
    other = await createTestUser("watch-other");
  });

  afterAll(async () => {
    await deleteTestUsers([owner, other].filter(Boolean));
  });

  test("the owner can save and read their services", async () => {
    const saved = await owner.client
      .from("user_watch_services")
      .upsert({ user_id: owner.id, region: "GB", provider_ids: [8, 9] });
    expect(saved.error).toBeNull();

    const read = await owner.client.from("user_watch_services").select("region, provider_ids").eq("user_id", owner.id);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([{ region: "GB", provider_ids: [8, 9] }]);
  });

  test("INV-002: another user and anon can't read or write someone's services", async () => {
    await owner.client.from("user_watch_services").upsert({ user_id: owner.id, region: "GB", provider_ids: [8, 9] });

    const theirs = await other.client.from("user_watch_services").select("region").eq("user_id", owner.id);
    expect(theirs.data).toEqual([]);

    const changed = await other.client
      .from("user_watch_services")
      .update({ provider_ids: [1] })
      .eq("user_id", owner.id)
      .select();
    expect(changed.data ?? []).toEqual([]);

    const forged = await other.client
      .from("user_watch_services")
      .insert({ user_id: owner.id, region: "US", provider_ids: [1] });
    expect(forged.error?.code).toBe("42501");

    const anon = await anonClient().from("user_watch_services").select("region").eq("user_id", owner.id);
    expect(anon.error != null || (anon.data ?? []).length === 0).toBe(true);

    const still = await owner.client.from("user_watch_services").select("provider_ids").eq("user_id", owner.id);
    expect(still.data).toEqual([{ provider_ids: [8, 9] }]);
  });

  test("a bad region is refused", async () => {
    const res = await owner.client.from("user_watch_services").upsert({ user_id: owner.id, region: "gb", provider_ids: [] });
    expect(res.error?.code).toBe("23514");
  });
});
