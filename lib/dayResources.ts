/**
 * What each prep day asks for and scores. Speedups are a share of "general" plus the day's own type.
 * Mirrored by guard_application() in supabase/schema.sql (tests/schema.test.ts checks parity).
 * Point values per item live in lib/calculator.ts.
 */
import { calculatePrepPoints, normalizeResources, sanitizeCount, type ResourceKey, type Resources } from "@/lib/calculator";
import { isDay, type Day } from "@/lib/titles";

/** What a player can say they will spend general speedups on. */
export const SPEEDUP_USES = ["construction", "research", "training"] as const;
export type SpeedupUse = (typeof SPEEDUP_USES)[number];

interface DayResources {
  /** Speedup types the day always counts. */
  speedups: readonly SpeedupUse[];
  /** A type the player may add for this day. */
  optional?: SpeedupUse;
  items: readonly ResourceKey[];
}

export const DAY_RESOURCES: Record<Day, DayResources> = {
  // Tempered Truegold is hidden until the kingdom unlocks it. To bring it back, add
  // "tempered_truegold_count" here and move its line in guard_application() back under day 1.
  // Research is optional on Day 1: some players spend it then instead of on Day 2.
  1: {
    speedups: ["construction"],
    optional: "research",
    items: ["truegold_count", "charm_guides_count", "charm_designs_count"],
  },
  2: {
    speedups: ["research"],
    items: [
      "truegold_dust_count",
      "mythic_hero_shards",
      "epic_hero_shards",
      "rare_hero_shards",
      "master_emblems_count",
      "master_manuscripts_count",
    ],
  },
  3: {
    speedups: [],
    items: [
      "advanced_taming_marks",
      "common_taming_marks",
      "mythic_hero_shards",
      "epic_hero_shards",
      "rare_hero_shards",
      "master_emblems_count",
      "master_manuscripts_count",
      "charm_guides_count",
      "charm_designs_count",
    ],
  },
  4: { speedups: ["training"], items: ["mithril_count", "forgehammers_count", "charm_guides_count", "charm_designs_count"] },
  5: {
    speedups: ["construction", "research", "training"],
    items: [
      "truegold_count",
      "truegold_dust_count",
      "mithril_count",
      "forgehammers_count",
      "satin_count",
      "gilded_threads_count",
      "artisans_visions_count",
      "advanced_taming_marks",
      "common_taming_marks",
    ],
  },
};

/** The speedup types counted for a day, given the player's Day 1 choice. */
export function dayTypes(day: number, researchOnDayOne = false): SpeedupUse[] {
  if (!isDay(day)) return [];
  const { speedups, optional } = DAY_RESOURCES[day];
  return optional && researchOnDayOne ? [...speedups, optional] : [...speedups];
}

/**
 * Day 4 awards the training title: only speedups score. Everything else asked that day is
 * for staff to see. Mirrors calculated_prep_points in supabase/schema.sql.
 */
export const isRanked = (day: number, key: ResourceKey) => day !== 4 || key === "speedups_mins";

/** The score stored and ranked for a day. */
export function dayPoints(day: number, input: Partial<Record<ResourceKey, unknown>>): number {
  const ranked = Object.entries(input).filter(([key]) => isRanked(day, key as ResourceKey));
  return calculatePrepPoints(Object.fromEntries(ranked));
}

/** Day 4 also asks which troops: the level trained or promoted to, and how. */
export const TROOP_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
export const TROOP_MODES = ["train", "promote", "both"] as const;
export type TroopMode = (typeof TROOP_MODES)[number];
export const TROOP_MODE_NAMES: Record<TroopMode, string> = { train: "Train", promote: "Promote", both: "Both" };

export const isTroopLevel = (value: unknown): value is number => (TROOP_LEVELS as readonly unknown[]).includes(value);
export const isTroopMode = (value: unknown): value is TroopMode => (TROOP_MODES as readonly unknown[]).includes(value);

/** "Lv 10 troops (promote)", or "" when none was declared. */
export function troopLabel(app: { troop_level?: number; troop_mode?: string | null }): string {
  if (!app.troop_level) return "";
  const mode = app.troop_mode === "both" ? "train and promote" : app.troop_mode;
  return `Lv ${app.troop_level} troops${mode ? ` (${mode})` : ""}`;
}

/** Zeroes everything that does not score on the given day. */
export function resourcesForDay(day: number, input: Partial<Record<ResourceKey, unknown>>): Resources {
  const config = isDay(day) ? DAY_RESOURCES[day] : null;
  const all = normalizeResources(input);
  for (const key of Object.keys(all) as ResourceKey[]) {
    const counts = config && (key === "speedups_mins" ? config.speedups.length > 0 : config.items.includes(key));
    if (!counts) all[key] = 0;
  }
  return all;
}

/** Drops duplicates and anything unknown. */
export function speedupUses(input: unknown): SpeedupUse[] {
  const list: unknown[] = Array.isArray(input) ? input : [];
  return SPEEDUP_USES.filter((use) => list.includes(use));
}

/**
 * The kingdom's rule: general speedups are split evenly between the uses the player ticked,
 * and a day counts only the shares for the types it takes.
 */
export function generalShare(day: number, generalMins: unknown, uses: unknown, researchOnDayOne = false): number {
  const types = dayTypes(day, researchOnDayOne);
  const picked = speedupUses(uses);
  const counted = picked.filter((use) => types.includes(use)).length;
  return counted ? Math.floor((sanitizeCount(generalMins) * counted) / picked.length) : 0;
}

/** Day 4 does not ask: all general speedups go to troop training. Otherwise the player's ticks. */
export const fixedUse = (day: number): SpeedupUse | null => (day === 4 ? "training" : null);

/** Everything stored about speedups for one application. */
export function countSpeedups(
  day: number,
  input: { own?: Partial<Record<SpeedupUse, unknown>>; generalMins?: unknown; uses?: unknown; researchOnDayOne?: boolean },
) {
  const optIn = input.researchOnDayOne === true;
  const types = dayTypes(day, optIn);
  const general = types.length ? sanitizeCount(input.generalMins) : 0;
  const fixed = fixedUse(day);
  const uses = general ? speedupUses(fixed ? [fixed] : input.uses) : [];
  const own = sanitizeCount(types.reduce((sum, use) => sum + sanitizeCount(input.own?.[use]), 0));
  const total = sanitizeCount(own + generalShare(day, general, uses, optIn));
  // Kept apart on Day 1, so the building plan does not spend research speedups.
  const research =
    day === 1 && optIn
      ? sanitizeCount(input.own?.research) + (uses.includes("research") ? Math.floor(general / uses.length) : 0)
      : 0;
  return {
    speedups_mins: total,
    day_speedups_mins: Math.min(own, total),
    general_speedups_mins: general,
    general_speedups_uses: uses,
    research_speedups_mins: Math.min(research, total),
  };
}

/** Speedups are typed in days; "2.5" and "2,5" both mean two and a half. */
export function daysToMinutes(value: unknown): number {
  const days = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(days) && days > 0 ? sanitizeCount(Math.round(days * 1440)) : 0;
}
