// started_at: when an entry last moved into In progress (owner said, 2026-12-01). The
// database sets it, like finished_at, so a user's client can't forge it. Pausing or
// finishing keeps it; going back to Up next clears it; starting again stamps a newer time.
import { randomInt } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { adminClient, createTestUser, deleteTestUsers, type TestUser } from "./helpers";

const invented = () => String(randomInt(10_000_000, 99_999_999));

describe("started_at", () => {
  let user: TestUser;
  const itemIds: string[] = [];
  const itemFor: Record<string, string> = {};

  const startedAt = async (entryId: string) => {
    const { data, error } = await adminClient().from("library_entries").select("started_at").eq("id", entryId).single();
    if (error) throw error;
    return data.started_at;
  };
  const add = async (key: string) => {
    const { data, error } = await user.client
      .from("library_entries")
      .insert({ item_id: itemFor[key], item_media_type: "movie" })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };
  const setStatus = async (entryId: string, status: "backlog" | "in_progress" | "paused" | "finished") => {
    const { error } = await user.client.from("library_entries").update({ status }).eq("id", entryId);
    if (error) throw error;
  };

  beforeAll(async () => {
    const keys = ["set", "kept", "cleared", "again", "forge"];
    const { data, error } = await adminClient()
      .from("items")
      .insert(keys.map((k) => ({ provider: "tmdb" as const, media_type: "movie" as const, provider_id: invented(), title: `Invented Start Film ${k}` })))
      .select("id, title");
    if (error) throw error;
    for (const row of data) {
      itemIds.push(row.id);
      itemFor[row.title.replace("Invented Start Film ", "")] = row.id;
    }
    user = await createTestUser("started-at");
  });

  afterAll(async () => {
    await deleteTestUsers([user].filter(Boolean));
    if (itemIds.length) await adminClient().from("items").delete().in("id", itemIds);
  });

  test("started_at is set when an entry starts", async () => {
    const id = await add("set");
    expect(await startedAt(id)).toBeNull();
    await setStatus(id, "in_progress");
    const stamp = await startedAt(id);
    expect(stamp).not.toBeNull();
    expect(Date.now() - new Date(stamp!).getTime()).toBeLessThan(60_000);
  });

  test("started_at is kept through pause and finish", async () => {
    const id = await add("kept");
    await setStatus(id, "in_progress");
    const first = await startedAt(id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await setStatus(id, "paused");
    expect(await startedAt(id)).toBe(first);
    await setStatus(id, "finished");
    expect(await startedAt(id)).toBe(first);
  });

  test("started_at is cleared on going back to Up next", async () => {
    const id = await add("cleared");
    await setStatus(id, "in_progress");
    expect(await startedAt(id)).not.toBeNull();
    await setStatus(id, "backlog");
    expect(await startedAt(id)).toBeNull();
  });

  test("starting again stamps a newer time", async () => {
    const id = await add("again");
    await setStatus(id, "in_progress");
    const first = await startedAt(id);
    await setStatus(id, "paused");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await setStatus(id, "in_progress");
    const second = await startedAt(id);
    expect(new Date(second!).getTime()).toBeGreaterThan(new Date(first!).getTime());
  });

  test("a user can't write started_at", async () => {
    const id = await add("forge");
    await setStatus(id, "in_progress");
    const before = await startedAt(id);
    const { error } = await user.client
      .from("library_entries")
      .update({ started_at: "2000-01-01T00:00:00.000Z" })
      .eq("id", id);
    expect(error).toBeNull();
    expect(await startedAt(id)).toBe(before);
  });
});
