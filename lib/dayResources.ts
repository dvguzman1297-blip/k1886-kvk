/**
 * What each prep day asks for and scores. Speedups are a share of "general" plus the day's own type.
 * Mirrored by guard_application() in supabase/schema.sql (tests/schema.test.ts checks parity).
 * Point values per item live in lib/calculator.ts.
 */
import { normalizeResources, sanitizeCount, type ResourceKey, type Resources } from "@/lib/calculator";
import { isDay, type Day } from "@/lib/titles";

export const DAY_RESOURCES: Record<Day, { speedup: string; items: readonly ResourceKey[] } | null> = {
  // Tempered Truegold is hidden until the kingdom unlocks it. To bring it back, add
  // "tempered_truegold_count" here and move its line in guard_application() back under day 1.
  1: { speedup: "Construction", items: ["truegold_count"] },
  2: { speedup: "Research", items: ["truegold_dust_count"] },
  3: null,
  4: { speedup: "Training", items: [] },
  5: null,
};

/** Zeroes everything that does not score on the given day. */
export function resourcesForDay(day: number, input: Partial<Record<ResourceKey, unknown>>): Resources {
  const config = isDay(day) ? DAY_RESOURCES[day] : null;
  const all = normalizeResources(input);
  for (const key of Object.keys(all) as ResourceKey[]) {
    const counts = config && (key === "speedups_mins" || config.items.includes(key));
    if (!counts) all[key] = 0;
  }
  return all;
}

/** What a player can say they will spend general speedups on. */
export const SPEEDUP_USES = ["construction", "research", "training"] as const;
export type SpeedupUse = (typeof SPEEDUP_USES)[number];

/** Drops duplicates and anything unknown. */
export function speedupUses(input: unknown): SpeedupUse[] {
  const list: unknown[] = Array.isArray(input) ? input : [];
  return SPEEDUP_USES.filter((use) => list.includes(use));
}

/**
 * The kingdom's rule: general speedups are split evenly between the uses the player ticked,
 * and a day counts only the share for its own type.
 */
export function generalShare(day: number, generalMins: unknown, uses: unknown): number {
  const type = isDay(day) ? DAY_RESOURCES[day]?.speedup.toLowerCase() : undefined;
  const picked = speedupUses(uses);
  if (!picked.some((use) => use === type)) return 0;
  return Math.floor(sanitizeCount(generalMins) / picked.length);
}

/** Speedups are typed in days; "2.5" and "2,5" both mean two and a half. */
export function daysToMinutes(value: unknown): number {
  const days = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(days) && days > 0 ? sanitizeCount(Math.round(days * 1440)) : 0;
}
