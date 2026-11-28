/** Dates of the current Kingdom of Power. Edit these two lines for each new KvK. */
export const PREP_START = Date.parse("2026-11-30T00:00:00Z");
export const BATTLE_START = Date.parse("2026-12-05T12:00:00Z");

const DAY_MS = 24 * 60 * 60 * 1000;

/** Prep days are consecutive UTC days. */
export const prepDayStart = (day: number) => PREP_START + (day - 1) * DAY_MS;

export function countdownParts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hrs: Math.floor(total / 3600) % 24,
    min: Math.floor(total / 60) % 60,
    sec: total % 60,
  };
}

/** The prep day and half-hour slot (UTC) in progress, or null outside preparation. */
export function currentSlot(now: number): { day: number; slot: string } | null {
  const day = Math.floor((now - PREP_START) / DAY_MS) + 1;
  if (day < 1 || day > 5) return null;
  const halfHour = 30 * 60 * 1000;
  return { day, slot: new Date(Math.floor(now / halfHour) * halfHour).toISOString().slice(11, 16) };
}

/** How many of a prep day's 48 slots have already started. */
export function startedSlots(day: number, now: number): number {
  const halfHours = Math.floor((now - prepDayStart(day)) / (30 * 60 * 1000));
  return Math.min(48, Math.max(0, halfHours + 1));
}

export type Status = "done" | "now" | "upcoming";

export function statusAt(now: number, start: number, end: number): Status {
  return now >= end ? "done" : now >= start ? "now" : "upcoming";
}

const utc = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export function formatUtc(time: number): string {
  return `${utc.format(time)}, ${new Date(time).toISOString().slice(11, 16)} UTC`;
}
