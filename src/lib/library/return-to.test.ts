import { expect, test } from "vitest";
import { safeReturnTo } from "./return-to";

test("safeReturnTo accepts the dashboard and library tabs", () => {
  for (const ok of ["/", "/?type=show", "/library", "/library?type=book"]) expect(safeReturnTo(ok)).toBe(ok);
});

test("safeReturnTo refuses anything off the allowlist", () => {
  for (const bad of ["//evil.test", "https://evil.test", "/library?type=x", "/library?type=book&y=1", "/search", ""]) {
    expect(safeReturnTo(bad)).toBeNull();
  }
});
