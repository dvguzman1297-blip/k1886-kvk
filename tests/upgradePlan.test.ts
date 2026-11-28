import { describe, expect, it } from "vitest";
import { planUpgrades, stepFromTcLevel, stepLabel } from "@/lib/upgradePlan";

const roomy = { truegold: 1_000_000, speedupMins: 100_000_000, speed: 0, doubleTime: false };

describe("upgrade plan", () => {
  it("reads Town Center levels", () => {
    expect(stepLabel(stepFromTcLevel(35)!)).toBe("TG 1");
    expect(stepLabel(stepFromTcLevel(48)!)).toBe("TG 3-3");
    expect(stepFromTcLevel(34)).toBeNull();
    expect(stepFromTcLevel(56)).toBeNull();
  });

  // Figures from a third-party planner the kingdom compared against, with its speed assumptions.
  it("matches a reference plan for Town Center TG3-3 to TG4-1", () => {
    // Exactly the TrueGold for those three steps, and no other building can move.
    const { upgrades } = planUpgrades({
      levels: [13, 20, 20, 20, 20, 20],
      truegold: 895,
      speedupMins: 100_000_000,
      speed: 126.7,
      doubleTime: true,
    });
    expect(upgrades).toHaveLength(1);
    expect(upgrades[0]).toMatchObject({ from: 13, to: 16, truegold: 895, bread: 248e6, wood: 248e6, stone: 48e6, iron: 12.4e6 });
    expect(Math.floor(upgrades[0].minutes / 60)).toBe(13 * 24 + 9);
  });

  it("never passes the Town Center or TG5", () => {
    const { upgrades } = planUpgrades({ ...roomy, levels: [18, 18, 18, 18, 18, 0] });
    expect(upgrades.map((u) => u.to)).toEqual([20, 20, 20, 20, 20, 20]);
  });

  it("stops at whichever runs out first", () => {
    const levels = [10, 10, 10, 10, 10, 0];
    expect(planUpgrades({ ...roomy, levels, truegold: 0 }).upgrades.map((u) => u.name)).toEqual([]);
    expect(planUpgrades({ ...roomy, levels, speedupMins: 0 }).upgrades).toEqual([]);
    const some = planUpgrades({ ...roomy, levels, truegold: 500 });
    expect(some.truegoldLeft).toBeGreaterThanOrEqual(0);
    expect(some.upgrades.reduce((sum, u) => sum + u.truegold, 0) + some.truegoldLeft).toBe(500);
  });
});
