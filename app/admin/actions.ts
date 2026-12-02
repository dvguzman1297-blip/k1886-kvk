"use server";

import { revalidatePath } from "next/cache";
import { announcingChanges } from "@/lib/announce";
import { applicationColumns, type AppointmentDetails } from "@/lib/appointmentDetails";
import { logAction } from "@/lib/audit";
import { getViewer } from "@/lib/auth";
import { discordMessages } from "@/lib/discord";
import { postToDiscord } from "@/lib/discordWebhook";
import { isOpenDay } from "@/lib/focus";
import { KINGDOM } from "@/lib/player";
import { isPlayerId, lookupPlayer } from "@/lib/playerLookup";
import { publicError } from "@/lib/publicError";
import { runAutoAssign } from "@/lib/runAutoAssign";
import { isTimeSlot } from "@/lib/slots";
import { createAdminClient } from "@/lib/supabase/admin";
import { VERIFICATION_BUCKET } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { TITLES, isTitleAllowed, type Title } from "@/lib/titles";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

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

export interface NewAppointment {
  playerId: string;
  /** Typed by staff; used only when the lookup service cannot be reached. */
  manual: { inGameName: string; allianceTag: string; tcLevel: number } | null;
  day: number;
  /** One appointment is made per window. */
  slots: string[];
  title: Title;
  /** What the public application form asks for; omitted, the request has no resources. */
  details?: AppointmentDetails;
}

/**
 * Staff seat someone by Player ID, whether or not that person has applied. The player and a request
 * with no resources are saved as needed, then assigned like any other application, once per window.
 * A window someone else already holds is never taken from them: the player is added as a request
 * for it instead, and automatic assignment decides later. While automatic assignment is off nobody
 * is seated at all: every time becomes a waiting request until it is run.
 */
export async function createAppointment(input: NewAppointment): Promise<ActionResult> {
  const { playerId, day, title } = input;
  const slots = [...new Set(Array.isArray(input.slots) ? input.slots : [])];
  if (!isPlayerId(playerId)) return { ok: false, error: "Enter a numeric Player ID." };
  if (!isOpenDay(day) || !isTitleAllowed(day, title)) return { ok: false, error: "Invalid day or title." };
  if (slots.length === 0 || !slots.every(isTimeSlot)) return { ok: false, error: "Select at least one valid time." };
  const columns = applicationColumns(day, input.details);
  if (!columns.ok) return columns;
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  // Players and their requests are written by the server: row-level security stops staff writing them.
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set." };

  const player = await findOrCreatePlayer(admin, input);
  if (!player.ok) return player;

  const { userId } = player;
  const columnValues = columns.columns;
  const setting = await admin.from("day_settings").select("auto_assign").eq("day_number", day).maybeSingle();
  if (setting.error) return { ok: false, error: publicError(setting.error) };
  const autoOn = Boolean(setting.data?.auto_assign);
  const queued: string[] = [];
  /** Seats the player in one window, or queues a request when someone else holds it. */
  const seat = async (slot: string): Promise<ActionResult> => {
    const existing = await admin
      .from("prep_applications")
      .select("id, status")
      .eq("user_id", userId)
      .eq("day_number", day)
      .eq("time_slot", slot)
      .eq("requested_title", title)
      .maybeSingle();
    if (existing.error) return finish(existing.error);

    let applicationId: string;
    if (existing.data) {
      applicationId = existing.data.id;
      if (existing.data.status === "rejected") {
        const restored = await supabase.from("prep_applications").update({ status: "pending" }).eq("id", applicationId);
        if (restored.error) return finish(restored.error);
      }
      if (input.details) {
        const updated = await admin.from("prep_applications").update(columnValues).eq("id", applicationId);
        if (updated.error) return finish(updated.error);
      }
    } else {
      const added = await admin
        .from("prep_applications")
        .insert({
          user_id: userId,
          day_number: day,
          time_slot: slot,
          requested_title: title,
          ...(columnValues),
        })
        .select("id")
        .single();
      if (added.error) return finish(added.error);
      applicationId = added.data.id;
    }

    // Off: keep everything as a waiting request, so names stay hidden until automatic assignment runs.
    if (!autoOn) {
      queued.push(slot);
      return { ok: true };
    }

    const holder = await admin
      .from("appointments_schedule")
      .select("application_id")
      .eq("day_number", day)
      .eq("time_slot", slot)
      .eq("assigned_title", title)
      .maybeSingle();
    if (holder.error) return finish(holder.error);
    if (holder.data && holder.data.application_id !== applicationId) {
      queued.push(slot);
      return { ok: true };
    }

    // As the staff member, so the appointment and the audit log carry their name.
    const { error } = await supabase.rpc("assign_appointment", {
      p_application: applicationId,
      p_slot: slot,
      p_title: title,
      p_replace: false,
    });
    if (error) {
      // Leave nothing behind that automatic assignment could seat elsewhere.
      if (!existing.data) await admin.from("prep_applications").delete().eq("id", applicationId);
      else if (existing.data.status === "rejected") {
        await supabase.from("prep_applications").update({ status: "rejected" }).eq("id", applicationId);
      }
    }
    return finish(error);
  };

  return announcingChanges(day, async () => {
    const done: string[] = [];
    for (const slot of slots) {
      const result = await seat(slot);
      if (!result.ok) {
        await runAutoAssign(day);
        const saved = done.length ? ` ${done.join(", ")} UTC ${done.length === 1 ? "was" : "were"} saved.` : "";
        return { ok: false, error: `${slot} UTC: ${result.error}${saved}` };
      }
      done.push(slot);
    }
    await runAutoAssign(day);
    return {
      ok: true,
      message: !autoOn
        ? `${slots.join(", ")} UTC ${slots.length === 1 ? "was" : "were"} added as waiting ${slots.length === 1 ? "request" : "requests"}. ${
            slots.length === 1 ? "It is" : "They are"
          } seated when automatic assignment runs.`
        : queued.length
        ? `${queued.join(", ")} UTC ${queued.length === 1 ? "is" : "are"} already taken, so ${queued.length === 1 ? "it was" : "they were"} added as ${queued.length === 1 ? "a request" : "requests"}. Automatic assignment will decide.`
        : undefined,
    };
  });
}

/** The profile to seat for a Player ID, creating one for someone who has never applied. */
async function findOrCreatePlayer(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  { playerId, manual, day }: NewAppointment,
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const fail = (error: string) => ({ ok: false as const, error });

  const known = await admin.from("profiles").select("id, verified").eq("player_id", playerId).order("created_at", { ascending: false });
  if (known.error) return fail(publicError(known.error));

  // One Player ID can have several profiles (one per device): prefer the one already in this day.
  let current = known.data[0];
  if (known.data.length > 1) {
    const applied = await admin
      .from("prep_applications")
      .select("user_id, status")
      .eq("day_number", day)
      .in("user_id", known.data.map((p) => p.id));
    if (applied.error) return fail(publicError(applied.error));
    const row = applied.data.find((a) => a.status === "approved") ?? applied.data[0];
    current = known.data.find((p) => p.id === row?.user_id) ?? current;
  }

  // Player details come from the lookup whenever it answers.
  const result = await lookupPlayer(playerId);
  let details: { in_game_name: string; alliance_tag: string; tc_level: number; tc_label: string | null; verified: boolean } | null = null;
  if (result.ok) {
    const p = result.player;
    if (p.kingdom !== KINGDOM) return fail(`That player is in Kingdom ${p.kingdom}, not Kingdom ${KINGDOM}.`);
    details = { in_game_name: p.name, alliance_tag: p.allianceTag, tc_level: p.tcLevel, tc_label: p.tcLabel, verified: true };
  } else if (result.reason === "not_found") {
    return fail("Player not found. Check the Player ID.");
  } else if (!current?.verified) {
    const name = String(manual?.inGameName ?? "").trim();
    const tag = String(manual?.allianceTag ?? "").trim();
    const tc = Number(manual?.tcLevel);
    if (!name || [...name].length > 40 || [...tag].length > 10 || !Number.isInteger(tc) || tc < 1 || tc > 200) {
      return fail("The player lookup is unavailable. Enter the name and TC level by hand.");
    }
    details = { in_game_name: name, alliance_tag: tag, tc_level: tc, tc_label: null, verified: false };
  }

  if (current) {
    if (details) {
      const saved = await admin.from("profiles").update(details).eq("id", current.id);
      if (saved.error) return fail(publicError(saved.error));
    }
    return { ok: true, userId: current.id };
  }
  if (!details) return fail("The player lookup is unavailable. Try again.");

  // A profile needs an auth user. This one has no password and an address that cannot receive mail.
  const created = await admin.auth.admin.createUser({ email: `added-${crypto.randomUUID()}@players.invalid`, email_confirm: true });
  if (created.error) return fail(publicError(created.error));
  const userId = created.data.user.id;
  const saved = await admin.from("profiles").insert({ id: userId, player_id: playerId, ...details });
  if (saved.error) {
    await admin.auth.admin.deleteUser(userId);
    return fail(publicError(saved.error));
  }
  return { ok: true, userId };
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

/**
 * Deletes individual requested times (and any appointment made from them). Cannot be undone.
 * Locked appointments are refused: unlock them first.
 */
export async function deleteRequests(applicationIds: string[], day: number): Promise<ActionResult> {
  const ids = [...new Set(Array.isArray(applicationIds) ? applicationIds : [])].filter((id) => typeof id === "string");
  if (ids.length === 0 || ids.length > 500) return { ok: false, error: "Select between 1 and 500 requests." };
  if (!isOpenDay(day)) return { ok: false, error: "Invalid day." };
  const supabase = await managerClient();
  if (!supabase) return DENIED;
  // Players' rows are written by the server: row-level security stops staff deleting them directly.
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set." };

  return announcingChanges(day, async () => {
    const locked = await supabase
      .from("appointments_schedule")
      .select("time_slot")
      .in("application_id", ids)
      .eq("is_locked", true);
    if (locked.error) return finish(locked.error);
    if (locked.data.length) {
      return finish({ message: `Appointment at ${locked.data.map((a) => a.time_slot).join(", ")} UTC is locked. Unlock it first.` });
    }

    const { data, error } = await admin.from("prep_applications").delete().in("id", ids).eq("day_number", day).select("id");
    if (error) return finish(error);
    if (data.length) await logAction("Deleted requested times", `Day ${day} · ${data.length} request(s)`);
    // Seats whoever was waiting for the freed windows.
    await runAutoAssign(day);
    return finish(null, data.length);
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
    // A one-off run: works while automatic assignment is off, and leaves it off.
    const message = await runAutoAssign(day, { force: true });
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
