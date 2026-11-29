"use server";

import { revalidatePath } from "next/cache";
import { announcingChanges } from "@/lib/announce";
import { logAction } from "@/lib/audit";
import { getViewer } from "@/lib/auth";
import { discordMessages } from "@/lib/discord";
import { postToDiscord } from "@/lib/discordWebhook";
import { publicError } from "@/lib/publicError";
import { runAutoAssign } from "@/lib/runAutoAssign";
import { isTimeSlot } from "@/lib/slots";
import { VERIFICATION_BUCKET } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { TITLES, type Title } from "@/lib/titles";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** RLS enforces permissions in the database; this just gives a clear message early. */
async function managerClient() {
  const { isManager } = await getViewer();
  return isManager ? createClient() : null;
}

const DENIED: ActionResult = { ok: false, error: "Only staff can do that." };

function finish(error: { message: string; code?: string } | null, changed = 1): ActionResult {
  revalidatePath("/admin");
  revalidatePath("/schedule");
  if (error) {
    // 23505 = unique violation: someone else took the window, or the player holds the other title.
    if (error.code === "23505") {
      return { ok: false, error: "Conflict: this title is taken, or the player already holds a title in that window." };
    }
    return { ok: false, error: publicError(error) };
  }
  return changed ? { ok: true } : { ok: false, error: "Nothing changed. Refresh and try again." };
}

export async function assignAppointment(
  applicationId: string,
  slot: string,
  title: Title,
  replace: boolean,
  day: number,
): Promise<ActionResult> {
  if (!isTimeSlot(slot) || !TITLES.includes(title)) return { ok: false, error: "Invalid slot or title." };
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { error } = await supabase.rpc("assign_appointment", {
      p_application: applicationId,
      p_slot: slot,
      p_title: title,
      p_replace: replace,
    });
    // Seats anyone the new assignment displaced.
    if (!error) await runAutoAssign(day);
    return finish(error);
  });
}

export async function removeAppointment(appointmentId: string, day: number): Promise<ActionResult> {
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { data, error } = await supabase.from("appointments_schedule").delete().eq("id", appointmentId).select("id");
    return finish(error, data?.length);
  });
}

export async function setAppointmentLock(appointmentId: string, locked: boolean, day: number): Promise<ActionResult> {
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { data, error } = await supabase
      .from("appointments_schedule")
      .update({ is_locked: Boolean(locked) })
      .eq("id", appointmentId)
      .select("id");
    if (!error && !locked) await runAutoAssign(day);
    return finish(error, data?.length);
  });
}

/** Approval happens by assigning; this covers rejecting and restoring. */
export async function setApplicationStatus(
  applicationIds: string[],
  status: "pending" | "rejected",
  day: number,
): Promise<ActionResult> {
  if (status !== "pending" && status !== "rejected") return { ok: false, error: "Invalid status." };
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { data, error } = await supabase.from("prep_applications").update({ status }).in("id", applicationIds).select("id");
    if (!error) await runAutoAssign(day);
    return finish(error, data?.length);
  });
}

/** Deletes a player's whole application for the day, including any appointment. Cannot be undone. */
export async function deleteApplication(userId: string, day: number): Promise<ActionResult> {
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { data, error } = await supabase.rpc("delete_application", { p_user: userId, p_day: day });
    // Seats whoever was waiting for the freed window.
    if (!error) await runAutoAssign(day);
    return finish(error, Number(data));
  });
}

export async function runAutoAssignNow(day: number): Promise<ActionResult> {
  if (!(await managerClient())) return DENIED;
  return announcingChanges(day, async () => {
    const message = await runAutoAssign(day);
    if (!message) await logAction("Ran automatic assignment", `Day ${day}`);
    return finish(message ? { message } : null);
  });
}

export async function setAutoAssign(day: number, enabled: boolean): Promise<ActionResult> {
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  return announcingChanges(day, async () => {
    const { data, error } = await supabase
      .from("day_settings")
      .update({ auto_assign: Boolean(enabled) })
      .eq("day_number", day)
      .select("day_number");
    if (!error && enabled) await runAutoAssign(day);
    return finish(error, data?.length);
  });
}

/** Posts the day's current appointments. The text is rebuilt here, never taken from the browser. */
export async function postScheduleToDiscord(day: number): Promise<ActionResult> {
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  const appointments = await supabase.from("appointments_schedule").select("application_id, time_slot, assigned_title").eq("day_number", day);
  if (appointments.error) return { ok: false, error: publicError(appointments.error) };
  if (appointments.data.length === 0) return { ok: false, error: "Nobody is assigned on this day yet." };

  const applications = await supabase
    .from("prep_applications")
    .select("id, profiles!inner(in_game_name, alliance_tag)")
    .in("id", appointments.data.map((a) => a.application_id));
  if (applications.error) return { ok: false, error: publicError(applications.error) };
  type Row = { id: string; profiles: { in_game_name: string; alliance_tag: string } };
  const players = new Map((applications.data as unknown as Row[]).map((a) => [a.id, a.profiles]));
  const lines = appointments.data.flatMap((a) => {
    const player = players.get(a.application_id);
    return player ? [{ ...player, time_slot: a.time_slot, assigned_title: a.assigned_title }] : [];
  });
  // Refuse a partial list rather than announce it as the schedule.
  if (lines.length !== appointments.data.length) return { ok: false, error: "Could not read every assigned player. Refresh and try again." };

  const failure = await postToDiscord(discordMessages(day, lines));
  if (!failure) await logAction("Posted schedule to Discord", `Day ${day}`);
  return failure ? { ok: false, error: failure } : { ok: true };
}

export async function getScreenshotUrl(path: string): Promise<{ url?: string; error?: string }> {
  const supabase = await managerClient();
  if (!supabase) return { error: "Not allowed." };
  const { data, error } = await supabase.storage.from(VERIFICATION_BUCKET).createSignedUrl(path, 300);
  return error ? { error: publicError(error) } : { url: data.signedUrl };
}
