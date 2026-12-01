import { describe, expect, test } from "vitest";
import { startedLabel } from "./started";

describe("startedLabel while the entry is going (In progress or Paused)", () => {
  test.each(["in_progress", "paused"] as const)("%s counts the days in", (status) => {
    expect(startedLabel("2026-11-12T09:30:00Z", "2026-12-01", status)).toBe("Started 12 Nov · 19 days in");
  });

  test("started the same UTC day", () => {
    expect(startedLabel("2026-12-01T00:05:00Z", "2026-12-01", "in_progress")).toBe("Started today");
  });

  test("one day in", () => {
    expect(startedLabel("2026-11-30T23:59:00Z", "2026-12-01", "paused")).toBe("Started 30 Nov · 1 day in");
  });
});

describe("startedLabel once the entry has stopped (Finished or Dropped)", () => {
  test.each(["finished", "dropped"] as const)("%s shows only the day", (status) => {
    expect(startedLabel("2026-11-12T09:30:00Z", "2026-12-01", status)).toBe("Started 12 Nov");
  });

  test("a stopped entry started today", () => {
    expect(startedLabel("2026-12-01T00:05:00Z", "2026-12-01", "finished")).toBe("Started today");
  });

  test("a stopped entry from another year shows the year", () => {
    expect(startedLabel("2025-03-04T10:00:00Z", "2026-12-01", "dropped")).toBe("Started 4 Mar 2025");
  });
});
