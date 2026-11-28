/**
 * What each prep day asks for and scores. Speedups are "general" plus the day's own type.
 * Mirrored by guard_application() in supabase/schema.sql (tests/schema.test.ts checks parity).
 * Point values per item live in lib/calculator.ts.
 */
import { normalizeResources, sanitizeCount, type ResourceKey, type Resources } from "@/lib/calculator";
import { isDay, type Day } from "@/lib/titles";

export const DAY_RESOURCES: Record<Day, { speedup: string; items: readonly ResourceKey[] } | null> = {
  1: { speedup: "Construction", items: ["truegold_count", "tempered_truegold_count"] },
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

/** Speedups are typed in days; "2.5" and "2,5" both mean two and a half. */
export function daysToMinutes(value: unknown): number {
  const days = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(days) && days > 0 ? sanitizeCount(Math.round(days * 1440)) : 0;
}
