/**
 * Temporary: appointments are open for Day 4 (troop training) only, asking for speedups and troops.
 * To reopen everything, set OPEN_DAYS to all five days and empty HIDDEN_ITEMS.
 * Display and the apply action only: the database still accepts the rest.
 */
import type { ResourceKey } from "@/lib/calculator";
import type { Day } from "@/lib/titles";

/**
 * Temporary: players cannot apply; only staff create appointments, in the Command Center.
 * Set to true to bring back the Apply page, buttons and action.
 */
export const PUBLIC_APPLICATIONS: boolean = false;

export const OPEN_DAYS: readonly Day[] = [4];

export const HIDDEN_ITEMS: readonly ResourceKey[] = ["mithril_count", "forgehammers_count", "charm_guides_count", "charm_designs_count"];

export const isOpenDay = (day: unknown): day is Day => OPEN_DAYS.includes(day as Day);

/** The requested day if it is open, otherwise the first open one. */
export const parseOpenDay = (value: unknown): Day => {
  const day = Number(value);
  return isOpenDay(day) ? day : OPEN_DAYS[0]!;
};

export const isShownItem = (key: ResourceKey) => !HIDDEN_ITEMS.includes(key);
