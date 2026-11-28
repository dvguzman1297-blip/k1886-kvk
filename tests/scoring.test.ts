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

  it("values what it ranks on Days 1 and 2 the same as the guide", () => {
    const names: Record<string, string> = {
      speedups_mins: "Construction speedups",
      truegold_count: "Truegold on buildings",
      tempered_truegold_count: "Tempered Truegold on buildings",
      truegold_dust_count: "Truegold Dust on research",
    };
    // Day 4 is left out on purpose: the kingdom ranks it by training speedups, which earn no event points.
    for (const day of [1, 2] as const) {
      const today = tasksForDay(day);
      for (const key of ["speedups_mins", ...DAY_RESOURCES[day]!.items]) {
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
