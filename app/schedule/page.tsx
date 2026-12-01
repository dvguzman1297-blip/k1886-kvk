import { ActiveAppointment } from "@/components/active-appointment";
import { AutoRefresh } from "@/components/auto-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { Timetable } from "@/components/timetable";
import { getViewer } from "@/lib/auth";
import { PUBLIC_APPLICATIONS, parseOpenDay } from "@/lib/focus";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { ScheduleEntry } from "@/lib/types";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const day = parseOpenDay((await searchParams).day);
  const { user, profile, isManager } = await getViewer();

  let entries: ScheduleEntry[] = [];
  let waiting: Record<number, number> | null = null;
  let frozen: number[] = [];
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const [schedule, queue, settings] = await Promise.all([
      supabase.rpc("get_public_schedule"),
      supabase.rpc("get_public_waiting"),
      supabase.from("day_settings").select("day_number, auto_assign"),
    ]);
    frozen = (settings.data ?? []).filter((d) => !d.auto_assign).map((d) => d.day_number as number);
    if (schedule.error) throw new Error(schedule.error.message);
    entries = schedule.data as ScheduleEntry[];
    if (isManager) {
      // The database returns nothing here to anyone else. Optional until schema.sql has been re-run.
      const ids = await supabase.rpc("get_schedule_player_ids");
      if (!ids.error) {
        const rows = ids.data as { appointment_id: string; player_id: string | null }[];
        const byAppointment = new Map(rows.map((r) => [r.appointment_id, r.player_id]));
        entries = entries.map((e) => ({ ...e, player_id: byAppointment.get(e.appointment_id) }));
      }
    }
    // Optional: shows "—" until schema.sql has been re-run.
    if (!queue.error) {
      const rows = queue.data as { day_number: number; players: number }[];
      waiting = Object.fromEntries(rows.map((r) => [r.day_number, Number(r.players)]));
    }
  }

  return (
    <div className="space-y-4">
      <AutoRefresh />
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">Castle Appointment Timetable</h1>
        <p className="text-sm text-slate-400">Kingdom of Power · KvK Prep Phase · refreshes every 30 seconds</p>
      </header>
      {!isSupabaseConfigured && <SetupNotice />}
      <ActiveAppointment entries={entries} />
      <Timetable
        entries={entries}
        waiting={waiting}
        frozenDays={frozen}
        initialDay={day}
        applicant={{ profile, isGuest: !user || Boolean(user.is_anonymous), enabled: isSupabaseConfigured }}
      />
      <details className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2 text-sm">
        <summary className="cursor-pointer font-semibold">How castle appointments work</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-300">
          {PUBLIC_APPLICATIONS ? (
            <>
              <li>Apply with your Player ID, what you will spend and the 30-minute windows you can be online.</li>
              <li>The highest points are seated first, one slot per player per day.</li>
              <li>If your chosen times are taken by higher scores, you are moved to a later slot, and lower scores shift along.</li>
            </>
          ) : (
            <li>Applications are closed. Ask a staff member for an appointment.</li>
          )}
          <li>Check the timetable. All times are UTC, and they can move until locked or finalised.</li>
          <li>Be online for your window and use the title buff while it is active.</li>
        </ol>
      </details>
    </div>
  );
}
