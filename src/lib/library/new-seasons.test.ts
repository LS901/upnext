import { describe, expect, test } from "vitest";
import { pickNewSeasons, type CatalogueSeason, type TrackedSeason } from "./new-seasons";

const TODAY = "2026-12-03";
const day = (offset: number) => new Date(Date.parse(TODAY) + offset * 86_400_000).toISOString().slice(0, 10);

const season = (n: number, airDate: string | null, showId = "show-a", extra: Partial<CatalogueSeason> = {}): CatalogueSeason => ({
  seasonId: `${showId}-s${n}`,
  showId,
  showTitle: `Show ${showId}`,
  imageUrl: null,
  seasonNumber: n,
  airDate,
  ...extra,
});
const tracked = (n: number, status: TrackedSeason["status"] = "finished", showId = "show-a"): TrackedSeason => ({
  showId,
  seasonNumber: n,
  status,
});
const pick = (t: TrackedSeason[], cat: CatalogueSeason[], excluded: string[] = []) =>
  pickNewSeasons(t, new Set(excluded), cat, TODAY).map((s) => s.seasonId);

describe("pickNewSeasons", () => {
  test("a later recent season of a followed show is new", () => {
    expect(pick([tracked(1)], [season(1, day(-300)), season(2, day(-5))])).toEqual(["show-a-s2"]);
  });

  test("a season numbered at or below the highest tracked isn't", () => {
    expect(pick([tracked(1), tracked(3)], [season(2, day(-5)), season(3, day(-5)), season(4, day(-5))])).toEqual(["show-a-s4"]);
  });

  test("a show with every season Dropped isn't followed", () => {
    expect(pick([tracked(1, "dropped"), tracked(2, "dropped")], [season(3, day(-5))])).toEqual([]);
  });

  test("a Dropped season still counts toward the highest tracked", () => {
    expect(pick([tracked(1), tracked(2, "dropped")], [season(2, day(-5)), season(3, day(-5))])).toEqual(["show-a-s3"]);
  });

  test("only Specials tracked still follows: season 1 aired 10 days ago is new", () => {
    expect(pick([tracked(0, "backlog")], [season(1, day(-10))])).toEqual(["show-a-s1"]);
  });

  test("Specials are never new", () => {
    expect(pick([tracked(1)], [season(0, day(-5)), season(2, day(-5))])).toEqual(["show-a-s2"]);
  });

  test("no air date qualifies and sorts last", () => {
    expect(pick([tracked(1)], [season(2, null), season(3, day(-5))])).toEqual(["show-a-s3", "show-a-s2"]);
  });

  test("aired 91 days ago doesn't; 90 does", () => {
    expect(pick([tracked(1)], [season(2, day(-91))])).toEqual([]);
    expect(pick([tracked(1)], [season(2, day(-90))])).toEqual(["show-a-s2"]);
  });

  test("an excluded season isn't", () => {
    expect(pick([tracked(1)], [season(2, day(-5))], ["show-a-s2"])).toEqual([]);
  });

  test("a show the user doesn't track isn't offered", () => {
    expect(pick([tracked(1)], [season(2, day(-5), "show-b")])).toEqual([]);
  });

  test("order: aired newest first, then upcoming soonest, then undated; at most 8", () => {
    const cat = [
      season(2, null, "u"),
      season(2, day(20), "p-late"),
      season(2, day(3), "p-soon"),
      season(2, day(-40), "old"),
      season(2, day(-2), "new"),
      season(2, day(0), "today"),
    ];
    const t = ["u", "p-late", "p-soon", "old", "new", "today"].map((id) => tracked(1, "finished", id));
    expect(pick(t, cat)).toEqual(["today-s2", "new-s2", "old-s2", "p-soon-s2", "p-late-s2", "u-s2"]);

    const many = Array.from({ length: 12 }, (_, i) => season(2, day(-i), `m${i}`));
    const manyTracked = many.map((s) => tracked(1, "finished", s.showId));
    expect(pick(manyTracked, many)).toHaveLength(8);
  });
});
