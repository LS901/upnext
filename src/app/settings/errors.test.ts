import { expect, test } from "vitest";
import { sectionErrors, WATCH_DOWN } from "./errors";

test("a watch error never reaches the username field", () => {
  expect(sectionErrors("watch-region")).toEqual({ profile: null, watch: "Pick a country from the list." });
  expect(sectionErrors("watch-down")).toEqual({ profile: null, watch: WATCH_DOWN });
});

test("a username error never reaches the streaming services section", () => {
  expect(sectionErrors("username-taken").watch).toBeNull();
  expect(sectionErrors("username").profile).not.toBeNull();
  expect(sectionErrors(undefined)).toEqual({ profile: null, watch: null });
});
