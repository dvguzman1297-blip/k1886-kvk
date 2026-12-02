import type { Resources } from "@/lib/calculator";
import { countSpeedups, isTroopLevel, isTroopMode, resourcesForDay, type SpeedupUse } from "@/lib/dayResources";

/** The same answers the public form collects. Counted totals are worked out here, not trusted. */
export interface AppointmentDetails {
  resources: Resources;
  ownSpeedupsMins: Partial<Record<SpeedupUse, number>>;
  researchOnDayOne: boolean;
  generalSpeedupsMins: number;
  generalSpeedupsUses: string[];
  troopLevel: number | null;
  troopMode: string | null;
}

/** The resource columns for a request, validated like a public application. */

export function applicationColumns(
  day: number,
  d: AppointmentDetails | undefined,
): { ok: true; columns: Record<string, unknown> } | { ok: false; error: string } {
  if (!d) return { ok: true, columns: {} };
  const troops = day === 4;
  if (troops && !(isTroopLevel(d.troopLevel) && isTroopMode(d.troopMode))) {
    return { ok: false, error: "Choose the troop level and whether they train, promote or both." };
  }
  const speedups = countSpeedups(day, {
    own: d.ownSpeedupsMins,
    generalMins: d.generalSpeedupsMins,
    uses: d.generalSpeedupsUses,
    researchOnDayOne: d.researchOnDayOne,
  });
  if (speedups.general_speedups_mins > 0 && speedups.general_speedups_uses.length === 0) {
    return { ok: false, error: "Tick what the general speedups will be used for." };
  }
  const resources = resourcesForDay(day, { ...d.resources, speedups_mins: speedups.speedups_mins });
  return {
    ok: true,
    columns: { ...resources, ...speedups, troop_level: troops ? d.troopLevel : 0, troop_mode: troops ? d.troopMode : null },
  };
}
