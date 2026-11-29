/**
 * Automatic appointment planning for one prep day.
 *
 * - Players are seated in order of rank score: projected points, on Day 4 multiplied by troop
 *   level (earliest submission breaks ties).
 * - One appointment per player per day.
 * - Fixed appointments (locked, placed by staff, or already started) are never moved.
 * - First, players get the windows they asked for, earliest first. A higher-ranked player is moved
 *   to another of their own windows when that lets someone else in.
 * - Then anyone still waiting is pushed later, from their first requested time: slot by slot they
 *   take a free window, or the window of a lower scorer, who is then pushed on in the same way (own
 *   free windows first). Whoever is still left at the end of the day waits.
 * - On Day 4 the requested title is preferred; the other is used when that fills more windows.
 */
import { rankScore } from "@/lib/matching";
import { TIME_SLOTS } from "@/lib/slots";
import { isTitleAllowed, titlesForDay, type Title } from "@/lib/titles";

export interface Request {
  id: string;
  /** Same person across devices: Player ID when known. */
  player: string;
  time_slot: string;
  requested_title: string;
  calculated_prep_points: number;
  troop_level?: number;
  created_at: string;
}

export interface Fixed {
  player: string;
  time_slot: string;
  assigned_title: string;
}

export interface Planned {
  application_id: string;
  time_slot: string;
  assigned_title: Title;
}

interface Seat {
  key: string;
  slot: string;
  title: Title;
  application_id: string;
  preferred: boolean;
}

/** `openFrom` is the index of the first slot that has not started yet. */
export function planAssignments(day: number, requests: readonly Request[], fixed: readonly Fixed[], openFrom = 0): Planned[] {
  const titles = titlesForDay(day);
  const taken = new Set(fixed.map((f) => `${f.time_slot}|${f.assigned_title}`));
  const seatedAlready = new Set(fixed.map((f) => f.player));

  const players = new Map<string, Request[]>();
  for (const r of requests) {
    if (seatedAlready.has(r.player) || !isTitleAllowed(day, r.requested_title)) continue;
    const list = players.get(r.player);
    if (list) list.push(r);
    else players.set(r.player, [r]);
  }

  const position = (slot: string) => (TIME_SLOTS as readonly string[]).indexOf(slot);

  const ranked = [...players.entries()]
    .map(([player, list]) => ({
      player,
      points: Math.max(...list.map(rankScore)),
      since: list.map((r) => r.created_at).sort()[0],
      list,
      first: Math.min(...list.map((r) => position(r.time_slot))),
      seats: seatsFor(list),
    }))
    .sort((a, b) => b.points - a.points || a.since.localeCompare(b.since) || a.player.localeCompare(b.player));

  function seatsFor(list: Request[]): Seat[] {
    const seats: Seat[] = [];
    for (const slot of new Set(list.map((r) => r.time_slot))) {
      if (position(slot) < openFrom) continue;
      const here = list.filter((r) => r.time_slot === slot).sort((a, b) => rankScore(b) - rankScore(a));
      for (const title of titles) {
        const key = `${slot}|${title}`;
        if (taken.has(key)) continue;
        const match = here.find((r) => r.requested_title === title);
        seats.push({ key, slot, title, application_id: (match ?? here[0]).id, preferred: Boolean(match) });
      }
    }
    return seats.sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.key.localeCompare(b.key));
  }

  // Augmenting-path matching in rank order.
  const holder = new Map<string, { index: number; seat: Seat }>();
  function seat(index: number, visited: Set<string>): boolean {
    const options = ranked[index].seats;
    const free = options.find((s) => !holder.has(s.key));
    if (free) {
      holder.set(free.key, { index, seat: free });
      return true;
    }
    for (const option of options) {
      if (visited.has(option.key)) continue;
      visited.add(option.key);
      if (seat(holder.get(option.key)!.index, visited)) {
        holder.set(option.key, { index, seat: option });
        return true;
      }
    }
    return false;
  }
  const unseated = ranked.map((_, index) => index).filter((index) => !seat(index, new Set()));

  /** A seat at a time the player may not have asked for, backed by their best application. */
  function seatAt(index: number, slot: string, title: Title): Seat {
    const { list } = ranked[index];
    const best = [...list].sort(
      (a, b) =>
        Number(b.requested_title === title) - Number(a.requested_title === title) ||
        rankScore(b) - rankScore(a) ||
        a.time_slot.localeCompare(b.time_slot),
    )[0];
    return { key: `${slot}|${title}`, slot, title, application_id: best.id, preferred: best.requested_title === title };
  }

  function pushLater(waiting: number) {
    let index = waiting;
    for (let i = Math.max(ranked[index].first, openFrom); i < TIME_SLOTS.length; i++) {
      const slot = TIME_SLOTS[i];
      const wanted = new Set(ranked[index].list.map((r) => r.requested_title));
      const open = titles
        .filter((title) => !taken.has(`${slot}|${title}`))
        .sort((a, b) => Number(wanted.has(b)) - Number(wanted.has(a)));

      const free = open.find((title) => !holder.has(`${slot}|${title}`));
      if (free) {
        holder.set(`${slot}|${free}`, { index, seat: seatAt(index, slot, free) });
        return;
      }
      // Compare scores: take the window of the lowest-ranked holder below this player.
      const weakest = open
        .map((title) => ({ title, index: holder.get(`${slot}|${title}`)!.index }))
        .filter((h) => h.index > index)
        .sort((a, b) => b.index - a.index)[0];
      if (!weakest) continue;
      holder.set(`${slot}|${weakest.title}`, { index, seat: seatAt(index, slot, weakest.title) });
      index = weakest.index;
      // Their own times come first.
      const own = ranked[index].seats.find((s) => !holder.has(s.key));
      if (own) {
        holder.set(own.key, { index, seat: own });
        return;
      }
    }
  }
  unseated.forEach(pushLater);

  return [...holder.values()]
    .map(({ seat: s }) => ({ application_id: s.application_id, time_slot: s.slot, assigned_title: s.title }))
    .sort((a, b) => a.time_slot.localeCompare(b.time_slot) || a.assigned_title.localeCompare(b.assigned_title));
}
