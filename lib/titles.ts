/** Title routing per KvK Prep Day. Mirrors "kvk-1886".title_allowed() in SQL. */

export const TITLES = ["Chief Minister", "Noble Advisor"] as const;
export type Title = (typeof TITLES)[number];

export const DAYS = [1, 2, 3, 4, 5] as const;
export type Day = (typeof DAYS)[number];

export const DAY_CONFIG: Record<Day, { focus: string; buff: string; titles: readonly Title[] }> = {
  1: { focus: "Construction", buff: "Construction Speed", titles: ["Chief Minister"] },
  2: { focus: "Research", buff: "Research Speed", titles: ["Chief Minister"] },
  3: { focus: "Pet Training", buff: "", titles: [] },
  4: { focus: "Training", buff: "Troop Training Speed", titles: ["Chief Minister", "Noble Advisor"] },
  5: { focus: "Power Boost", buff: "", titles: [] },
};

/** Days without titles still take declared resources, with no title or time slot. */
export const hasSlots = (day: number) => titlesForDay(day).length > 0;

export function isDay(value: unknown): value is Day {
  return DAYS.includes(value as Day);
}

export function parseDay(value: unknown, fallback: Day = 1): Day {
  const n = Number(value);
  return isDay(n) ? n : fallback;
}

export function titlesForDay(day: number): readonly Title[] {
  return isDay(day) ? DAY_CONFIG[day].titles : [];
}

export function isTitleAllowed(day: number, title: string): title is Title {
  return (titlesForDay(day) as readonly string[]).includes(title);
}
