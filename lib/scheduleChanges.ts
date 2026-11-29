import { escapeDiscord, playerHandle, splitMessages } from "@/lib/discord";
import { DAY_CONFIG, parseDay } from "@/lib/titles";

export interface Seat {
  /** Identifies the person across devices: Player ID, else the account. */
  player: string;
  in_game_name: string;
  alliance_tag: string;
  time_slot: string;
  assigned_title: string;
  /** True when the player did not ask for this time. */
  outside?: boolean;
}

export interface Change {
  seat: Seat;
  /** "new" and "moved" give the seat now held; "lost" gives the seat that was held. */
  kind: "new" | "moved" | "lost";
  from?: Seat;
}

const same = (a: Seat, b: Seat) => a.player === b.player && a.time_slot === b.time_slot && a.assigned_title === b.assigned_title;

/** What is different between two snapshots of one day's appointments. */
export function diffSchedules(before: readonly Seat[], after: readonly Seat[]): Change[] {
  const gained = after.filter((a) => !before.some((b) => same(a, b)));
  const lost = before.filter((b) => !after.some((a) => same(a, b)));

  const changes: Change[] = gained.map((seat) => {
    // A seat given up by the same player means they moved.
    const i = lost.findIndex((l) => l.player === seat.player);
    return i < 0 ? { seat, kind: "new" } : { seat, kind: "moved", from: lost.splice(i, 1)[0] };
  });
  changes.push(...lost.map((seat): Change => ({ seat, kind: "lost" })));
  return changes.sort((a, b) => a.seat.time_slot.localeCompare(b.seat.time_slot));
}

const slot = (s: Seat) => `**${escapeDiscord(s.assigned_title)}** at **${s.time_slot} UTC**`;

export function changeLine({ seat, kind, from }: Change): string {
  const who = playerHandle(seat);
  if (kind === "lost") return `${who} - You no longer hold ${slot(seat)}`;
  const note = seat.outside ? " - later than your chosen times" : "";
  if (kind === "new") {
    const verb = seat.assigned_title === "Turn" ? "You are down for" : "You are assigned as";
    return `${who} - ${verb} ${slot(seat)}${note}`;
  }
  return `${who} - Moved to ${slot(seat)} (was ${from!.assigned_title === seat.assigned_title ? "" : `${from!.assigned_title} `}${from!.time_slot} UTC)${note}`;
}

export function changeMessages(day: number, changes: readonly Change[]): string[] {
  if (changes.length === 0) return [];
  const d = parseDay(day);
  return splitMessages(`## 👑 KvK Prep Day ${d} — ${DAY_CONFIG[d].focus} · schedule update`, changes.map(changeLine));
}
