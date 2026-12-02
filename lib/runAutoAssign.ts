import { planAssignments, type Fixed, type Request } from "@/lib/autoAssign";
import { startedSlots } from "@/lib/event";
import { TIME_SLOTS } from "@/lib/slots";
import { createAdminClient } from "@/lib/supabase/admin";
import { titlesForDay } from "@/lib/titles";

const PAGE_SIZE = 1000;

/**
 * Re-plans one day and saves it. Server only (service role). Does nothing when staff have switched
 * automatic assignment off, unless `force` is set (staff pressing "Run"). Returns an error message instead of throwing, so a submission that
 * already succeeded is never reported as failed.
 */
export async function runAutoAssign(day: number, { force = false }: { force?: boolean } = {}): Promise<string | null> {
  if (titlesForDay(day).length === 0) return null;
  const admin = createAdminClient();
  if (!admin) return "SUPABASE_SERVICE_ROLE_KEY is missing";

  // The database refuses a plan if applications changed while it was being computed.
  for (let attempt = 0; attempt < 3; attempt++) {
    const setting = await admin.from("day_settings").select("auto_assign").eq("day_number", day).maybeSingle();
    if (setting.error) return report(setting.error.message);
    // Off is the default: a missing setting counts as off.
    if (!force && !setting.data?.auto_assign) return null;

    const version = await admin.rpc("schedule_version", { p_day: day });
    if (version.error) return report(version.error.message);

    const requests: (Request & { user_id: string })[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const page = await admin
        .from("prep_applications")
        .select("id, user_id, time_slot, requested_title, calculated_prep_points, troop_level, created_at, profiles!inner(player_id)")
        .eq("day_number", day)
        .neq("status", "rejected")
        .order("id")
        .range(from, from + PAGE_SIZE - 1);
      if (page.error) return report(page.error.message);
      const rows = page.data as unknown as (Omit<Request, "player"> & { user_id: string; profiles: { player_id: string | null } })[];
      requests.push(...rows.map((r) => ({ ...r, player: r.profiles.player_id ?? r.user_id })));
      if (rows.length < PAGE_SIZE) break;
    }

    const appointments = await admin
      .from("appointments_schedule")
      .select("application_id, user_id, time_slot, assigned_title, is_locked, source")
      .eq("day_number", day);
    if (appointments.error) return report(appointments.error.message);

    const playerOf = new Map(requests.map((r) => [r.user_id, r.player]));
    // Slots that have started keep whoever holds them.
    const openFrom = startedSlots(day, Date.now());
    const started = new Set<string>(TIME_SLOTS.slice(0, openFrom));
    // Every unlocked appointment is re-planned, whoever made it; only a lock (or a started slot) pins one.
    const kept = appointments.data.filter((a) => !a.is_locked && started.has(a.time_slot));
    const fixed: Fixed[] = appointments.data
      .filter((a) => a.is_locked || started.has(a.time_slot))
      .map((a) => ({ player: playerOf.get(a.user_id) ?? a.user_id, time_slot: a.time_slot, assigned_title: a.assigned_title }));

    const saved = await admin.rpc("apply_auto_schedule", {
      p_day: day,
      p_plan: [
        ...planAssignments(day, requests, fixed, openFrom),
        // The save replaces all unlocked rows, so started ones are written back.
        ...kept.map(({ application_id, time_slot, assigned_title }) => ({ application_id, time_slot, assigned_title })),
      ],
      p_version: version.data,
      p_force: force,
    });
    if (saved.error) return report(saved.error.message);
    if (saved.data === true) return null;
  }
  return report("applications kept changing; run it again");
}

function report(message: string) {
  console.error("Auto-assign failed:", message);
  return message;
}
