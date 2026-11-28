/** The 48 half-hour windows of a UTC day: "00:00" … "23:30". */
export const TIME_SLOTS: readonly string[] = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

export function isTimeSlot(value: unknown): value is string {
  return typeof value === "string" && TIME_SLOTS.includes(value);
}

/** The windows directly before and after, within the same prep day. */
export function adjacentSlots(slot: string): string[] {
  const i = TIME_SLOTS.indexOf(slot);
  if (i < 0) return [];
  return [TIME_SLOTS[i - 1], TIME_SLOTS[i + 1]].filter((s): s is string => Boolean(s));
}
