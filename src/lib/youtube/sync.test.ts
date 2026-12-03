// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { YouTubeError } from "@/lib/providers/youtube";
import { syncOnHome } from "./sync";

vi.mock("server-only", () => ({}));

afterEach(() => vi.restoreAllMocks());

// A client whose claim update fails as given, so syncPlaylist throws there.
function client(claim: () => Promise<unknown>) {
  const chain = { update: () => chain, eq: () => chain, or: () => chain, select: claim };
  return { from: () => chain } as never;
}

test("Home's sync never breaks Home: a YouTube failure is logged with its status only", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(syncOnHome(client(() => Promise.reject(new YouTubeError(503))), "user-1")).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledExactlyOnceWith("YouTube request failed (status 503)");
});

test("Home's sync never breaks Home: a database failure is logged with its code only", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failing = client(async () => ({ data: null, error: { code: "42501", message: "secret detail about user-1" } }));
  await expect(syncOnHome(failing, "user-1")).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledExactlyOnceWith("YouTube sync failed (42501)");
});
