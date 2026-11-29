import { titlesForDay } from "@/lib/titles";
import { TIME_SLOTS, adjacentSlots } from "@/lib/slots";
import type { ApplicationWithProfile, Appointment, ScheduleEntry } from "@/lib/types";

/**
 * What applicants are compared by. Troop level is only set on Day 4, where the score is the
 * speedup points multiplied by that level; elsewhere this is just the points.
 */
export function rankScore(app: { calculated_prep_points: number; troop_level?: number }): number {
  return app.calculated_prep_points * (app.troop_level || 1);
}

/** Highest rank score first; earlier submission breaks ties. */
export function rankApplicants<T extends { calculated_prep_points: number; troop_level?: number; created_at: string }>(
  applications: readonly T[],
): T[] {
  return [...applications].sort(
    (a, b) =>
      rankScore(b) - rankScore(a) || a.created_at.localeCompare(b.created_at),
  );
}

/** One player's open requests (possibly both titles) around a window. */
export interface Applicant {
  /** The player's highest-scoring request; used for ranking and display. */
  best: ApplicationWithProfile;
  requests: ApplicationWithProfile[];
}

function groupByPlayer(applications: readonly ApplicationWithProfile[]): Applicant[] {
  const players = new Map<string, Applicant>();
  for (const app of rankApplicants(applications.filter((a) => a.status !== "rejected"))) {
    const existing = players.get(app.user_id);
    if (existing) existing.requests.push(app);
    else players.set(app.user_id, { best: app, requests: [app] });
  }
  return [...players.values()];
}

/** Players who asked for this window, ranked. */
export function applicantsForSlot(applications: readonly ApplicationWithProfile[], slot: string) {
  return groupByPlayer(applications.filter((a) => a.time_slot === slot));
}

/** Players from the neighbouring windows who did not ask for this one. */
export function adjacentApplicants(applications: readonly ApplicationWithProfile[], slot: string) {
  const here = new Set(applicantsForSlot(applications, slot).map((a) => a.best.user_id));
  const neighbours = adjacentSlots(slot);
  return groupByPlayer(applications.filter((a) => neighbours.includes(a.time_slot) && !here.has(a.user_id)));
}

/** The request to assign for a title: the one that asked for it, if any. */
export function requestForTitle(applicant: Applicant, title: string) {
  return applicant.requests.find((a) => a.requested_title === title) ?? applicant.best;
}

/** Highest-ranked applicant for a window who has no appointment yet that day. */
export function suggestedApplicant(
  applications: readonly ApplicationWithProfile[],
  appointments: readonly Appointment[],
  slot: string,
) {
  const placed = new Set(appointments.map((a) => a.user_id));
  return applicantsForSlot(applications, slot).find((a) => !placed.has(a.best.user_id));
}

export function scheduleMetrics(day: number, entries: readonly ScheduleEntry[]) {
  const today = entries.filter((e) => e.day_number === day);
  // A player's savings count once, even if they hold several windows.
  const points = new Map<number, number>();
  for (const e of today) {
    points.set(e.player_key, Math.max(points.get(e.player_key) ?? 0, e.calculated_prep_points));
  }
  return {
    assignedPlayers: points.size,
    openSlots: titlesForDay(day).length * TIME_SLOTS.length - today.length,
    projectedPoints: [...points.values()].reduce((sum, p) => sum + p, 0),
  };
}
