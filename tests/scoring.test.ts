import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POINT_VALUES } from "@/lib/calculator";
import { DAY_RESOURCES } from "@/lib/dayResources";
import { DAY_SUMMARY, EVENT_DAYS, TROOP_POINTS, tasksForDay } from "@/lib/scoring";
import { DAYS } from "@/lib/titles";

describe("event scoring", () => {
  it("has the number of active tasks the in-game days list", () => {
    expect(DAYS.map((d) => tasksForDay(d).length)).toEqual([9, 17, 11, 19, 19]);
  });

  it("values what it ranks the same as the guide", () => {
    const names: Record<string, string> = {
      speedups_mins: "Construction speedups",
      truegold_count: "Truegold on buildings",
      tempered_truegold_count: "Tempered Truegold on buildings",
      truegold_dust_count: "Truegold Dust on research",
      common_taming_marks: "Common Taming Mark",
      advanced_taming_marks: "Advanced Taming Mark",
      master_emblems_count: "Master Emblem",
      master_manuscripts_count: "Master's Manuscript",
      rare_hero_shards: "Rare hero shard",
      epic_hero_shards: "Epic hero shard",
      mythic_hero_shards: "Mythic hero shard",
      mithril_count: "Mithril",
      forgehammers_count: "Forgehammer",
    };
    for (const day of DAYS) {
      const today = tasksForDay(day);
      const { speedups, items } = DAY_RESOURCES[day];
      // Day 4 speedups are left out on purpose: the kingdom ranks by them, but they earn no event points.
      for (const key of [...(speedups.length && day !== 4 ? ["speedups_mins"] : []), ...items.filter((item) => POINT_VALUES[item] > 0)]) {
        expect(today.find((task) => task.name === names[key])?.points, `day ${day} ${key}`).toBe(POINT_VALUES[key as keyof typeof POINT_VALUES]);
      }
    }
    expect(tasksForDay(4).find((task) => task.name === "Train a T11 troop")?.points).toBe(TROOP_POINTS[11]);
  });

  it("has an image for every headline icon", () => {
    for (const { icon } of DAYS.flatMap((d) => DAY_SUMMARY[d].highlights)) {
      expect(existsSync(new URL(`../public/icons/${icon}.png`, import.meta.url)), icon).toBe(true);
    }
  });

  it("gives quickest routes that reach the third milestone", () => {
    expect(34 * 6000).toBeGreaterThanOrEqual(EVENT_DAYS[1].milestones[2]);
    expect(34 * 8000).toBeGreaterThanOrEqual(EVENT_DAYS[2].milestones[2]);
    expect(38 * 8000).toBeGreaterThanOrEqual(EVENT_DAYS[3].milestones[2]);
    expect(42 * 6000).toBeGreaterThanOrEqual(EVENT_DAYS[5].milestones[2]);
  });
});
