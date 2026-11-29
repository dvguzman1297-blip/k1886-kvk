import { ApplyForm } from "./apply-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { SetupNotice } from "@/components/setup-notice";
import { formatPoints } from "@/lib/calculator";
import { getViewer } from "@/lib/auth";
import { troopLabel } from "@/lib/dayResources";
import { rankScore } from "@/lib/matching";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { parseDay } from "@/lib/titles";
import type { PrepApplication } from "@/lib/types";

const TONE = { pending: "amber", approved: "green", rejected: "red" } as const;

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const day = parseDay((await searchParams).day);
  const { user, profile } = await getViewer();

  let mine: PrepApplication[] = [];
  let appointments: { day_number: number; time_slot: string; assigned_title: string }[] = [];
  if (user) {
    const supabase = await createClient();
    // Filter explicitly: managers' RLS would otherwise return everyone's rows.
    const { data, error } = await supabase
      .from("prep_applications")
      .select("*")
      .eq("user_id", user.id)
      .order("day_number")
      .order("time_slot");
    if (error) throw new Error(error.message);
    mine = data as PrepApplication[];
    const held = await supabase
      .from("appointments_schedule")
      .select("day_number, time_slot, assigned_title")
      .eq("user_id", user.id)
      .order("day_number")
      .order("time_slot");
    if (held.error) throw new Error(held.error.message);
    appointments = held.data;
  }

  return (
    <div className="space-y-5">
      {/* The form carries its own visible title. */}
      <h1 className="sr-only">Apply for a castle appointment</h1>
      {!isSupabaseConfigured && <SetupNotice />}

      {mine.length > 0 && (
        <Card>
          <CardTitle>My applications</CardTitle>
          {appointments.map((a) => (
            <p key={`${a.day_number} ${a.time_slot}`} className="mb-2 text-sm font-semibold text-emerald-300">
              Your appointment: Day {a.day_number} · {a.assigned_title} at {a.time_slot} UTC
              {!mine.some((m) => m.day_number === a.day_number && m.time_slot === a.time_slot) && (
                <span className="font-normal text-amber-300"> (later than the times you chose)</span>
              )}
            </p>
          ))}
          <ul className="flex flex-wrap gap-2">
            {mine.map((a) => (
              <li key={a.id}>
                <Badge tone={a.time_slot ? TONE[a.status] : "green"}>
                  Day {a.day_number} ·{" "}
                  {a.time_slot
                    ? `${a.time_slot} · ${a.requested_title} · ${a.troop_level ? `${troopLabel(a)} · ` : ""}${formatPoints(rankScore(a))} pts · ${a.status}`
                    : `resources sent · ${formatPoints(a.calculated_prep_points)} pts`}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            Below are the times you asked for. Your actual appointment can differ; the timetable shows it too.
          </p>
        </Card>
      )}

      <ApplyForm key={day} initialDay={day} profile={profile} isGuest={!user || Boolean(user.is_anonymous)} enabled={isSupabaseConfigured} />
    </div>
  );
}
