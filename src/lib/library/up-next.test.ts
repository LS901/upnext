// @vitest-environment node
import { expect, test, vi } from "vitest";
import { placeInUpNext } from "./up-next";

vi.mock("server-only", () => ({}));

// A chainable query that records which filters were applied.
function client(entry: Record<string, unknown>) {
  const calls: string[][] = [];
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "or", "order", "range"]) {
      q[m] = (...args: unknown[]) => {
        calls.push([m, ...args.map(String)]);
        return q;
      };
    }
    q.maybeSingle = async () => ({ data: entry, error: null });
    q.then = (resolve: (v: unknown) => void) => resolve({ data: [{ id: "e1", up_next_position: 1 }], error: null });
    void table;
    return q;
  };
  return { supabase: { from: query } as never, calls };
}

test("the TV queue is seasons plus own TV items", async () => {
  const { supabase, calls } = client({ id: "e1", status: "backlog", item_media_type: "show", season_id: null, up_next_position: 1 });
  await placeInUpNext(supabase, "u1", "e1", null);
  expect(calls).toContainEqual(["or", "season_id.not.is.null,item_media_type.eq.show"]);
});

test("other queues still filter by their type", async () => {
  const { supabase, calls } = client({ id: "e1", status: "backlog", item_media_type: "game", season_id: null, up_next_position: 1 });
  await placeInUpNext(supabase, "u1", "e1", null);
  expect(calls).toContainEqual(["eq", "item_media_type", "game"]);
  expect(calls.some((c) => c[0] === "or")).toBe(false);
});
