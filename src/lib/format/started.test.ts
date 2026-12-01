import { expect, test } from "vitest";
import { startedLabel } from "./started";

test("started some days ago", () => {
  expect(startedLabel("2026-11-12T09:30:00Z", "2026-12-01")).toBe("Started 12 Nov · 19 days in");
});

test("started the same UTC day", () => {
  expect(startedLabel("2026-12-01T00:05:00Z", "2026-12-01")).toBe("Started today");
});

test("one day in", () => {
  expect(startedLabel("2026-11-30T23:59:00Z", "2026-12-01")).toBe("Started 30 Nov · 1 day in");
});
