import { describe, expect, it } from "vitest";
import { BATTLE_START, PREP_START, countdownParts, currentSlot, formatUtc, prepDayStart, startedSlots, statusAt } from "@/lib/event";

describe("event dates", () => {
  it("shows the phase starts in UTC", () => {
    expect(formatUtc(PREP_START)).toBe("Mon, Nov 30, 00:00 UTC");
    expect(formatUtc(BATTLE_START)).toBe("Sat, Dec 5, 12:00 UTC");
    expect(formatUtc(prepDayStart(5))).toBe("Fri, Dec 4, 00:00 UTC");
  });

  it("counts down and never goes negative", () => {
    expect(countdownParts(Date.parse("2026-11-30T00:00:00Z") - Date.parse("2026-11-28T12:51:28Z"))).toEqual({ days: 1, hrs: 11, min: 8, sec: 32 });
    expect(countdownParts(-5000)).toEqual({ days: 0, hrs: 0, min: 0, sec: 0 });
  });

  it("finds the day and slot in progress", () => {
    expect(currentSlot(PREP_START - 1)).toBeNull();
    expect(currentSlot(PREP_START)).toEqual({ day: 1, slot: "00:00" });
    expect(currentSlot(Date.parse("2026-12-03T14:59:59Z"))).toEqual({ day: 4, slot: "14:30" });
    expect(currentSlot(prepDayStart(6))).toBeNull();
  });

  it("counts the slots that have started", () => {
    expect(startedSlots(1, PREP_START - 1)).toBe(0);
    expect(startedSlots(1, PREP_START)).toBe(1);
    expect(startedSlots(1, Date.parse("2026-11-30T02:45:00Z"))).toBe(6);
    expect(startedSlots(2, PREP_START)).toBe(0);
    expect(startedSlots(1, prepDayStart(3))).toBe(48);
  });

  it("knows what is live", () => {
    expect(statusAt(prepDayStart(2) - 1, prepDayStart(1), prepDayStart(2))).toBe("now");
    expect(statusAt(prepDayStart(2), prepDayStart(1), prepDayStart(2))).toBe("done");
    expect(statusAt(0, prepDayStart(1), prepDayStart(2))).toBe("upcoming");
  });
});
