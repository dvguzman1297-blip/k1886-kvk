import { TIME_SLOTS } from "@/lib/slots";

/** Selection after dragging from one slot to another: the whole time range is added or removed. */
export function applyRange(base: ReadonlySet<string>, from: string, to: string): Set<string> {
  const a = TIME_SLOTS.indexOf(from);
  const b = TIME_SLOTS.indexOf(to);
  const next = new Set(base);
  if (a < 0 || b < 0) return next;
  // Starting on a selected slot erases; starting on an empty one selects.
  const erase = base.has(from);
  for (const slot of TIME_SLOTS.slice(Math.min(a, b), Math.max(a, b) + 1)) {
    if (erase) next.delete(slot);
    else next.add(slot);
  }
  return next;
}

/** Merges half-hour slots into stretches: ["00:00", "00:30"] -> ["00:00–01:00"]. */
export function slotRanges(slots: readonly string[]): string[] {
  const picked = [...new Set(slots.map((s) => TIME_SLOTS.indexOf(s)))].filter((i) => i >= 0).sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const i of picked) {
    const last = runs[runs.length - 1];
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  // A stretch ends when its last window does; after 23:30 that is 00:00.
  return runs.map(([from, to]) => `${TIME_SLOTS[from]}–${TIME_SLOTS[(to + 1) % TIME_SLOTS.length]}`);
}

/** A UTC "HH:MM" slot shown in a zone that is `offsetMinutes` ahead of UTC. */
export function toLocalTime(slot: string, offsetMinutes: number): string {
  const [h, m] = slot.split(":").map(Number);
  const total = (((h * 60 + m + offsetMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function zoneName(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  return `UTC${sign}${Math.floor(abs / 60)}${abs % 60 ? `:${String(abs % 60).padStart(2, "0")}` : ""}`;
}
