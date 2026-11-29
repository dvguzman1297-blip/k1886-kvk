import { redirect } from "next/navigation";
import { AutoPanel } from "./auto-panel";
import { Declarations } from "./declarations";
import { DiscordPanel } from "./discord-panel";
import { Scheduler } from "./scheduler";
import { AutoRefresh } from "@/components/auto-refresh";
import { DayTabs } from "@/components/day-tabs";
import { SetupNotice } from "@/components/setup-notice";
import { Card } from "@/components/ui/card";
import { getViewer } from "@/lib/auth";
import { discordMessages, type PingLine } from "@/lib/discord";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { DAY_CONFIG, parseDay } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";

const PAGE_SIZE = 1000; // PostgREST's default row cap.

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  if (!isSupabaseConfigured) return <SetupNotice />;

  const day = parseDay((await searchParams).day);
  const { user, isManager } = await getViewer();
  if (!user || user.is_anonymous) redirect("/login?next=/admin");
  if (!isManager) {
    return <Card>The Command Center is limited to the Minister of Justice, the King and admins.</Card>;
  }

  const supabase = await createClient();

  const applications: ApplicationWithProfile[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("prep_applications")
      .select("*, profiles!inner(in_game_name, alliance_tag, tc_level, tc_label, player_id, verified)")
      .eq("day_number", day)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    applications.push(...(data as unknown as ApplicationWithProfile[]));
    if (data.length < PAGE_SIZE) break;
  }

  const { data, error } = await supabase.from("appointments_schedule").select("*").eq("day_number", day);
  if (error) throw new Error(error.message);
  const appointments = data as Appointment[];

  const setting = await supabase.from("day_settings").select("auto_assign").eq("day_number", day).maybeSingle();
  if (setting.error) throw new Error(setting.error.message);

  const appById = new Map(applications.map((a) => [a.id, a]));
  const pings: PingLine[] = appointments.flatMap((a) => {
    const app = appById.get(a.application_id);
    return app ? [{ ...app.profiles, assigned_title: a.assigned_title, time_slot: a.time_slot }] : [];
  });

  return (
    <div className="space-y-5">
      <AutoRefresh />
      <div>
        <h1 className="text-2xl font-bold">MOJ / King Command Center</h1>
        <p className="text-sm text-slate-400">Applicants ranked by point potential in every 30-minute window · UTC</p>
      </div>
      <DayTabs basePath="/admin" active={day} />
      {DAY_CONFIG[day].titles.length === 0 ? (
        <Declarations key={day} day={day} applications={applications} />
      ) : (
        <>
          <AutoPanel day={day} enabled={setting.data?.auto_assign ?? true} />
          {/* key resets the selected slot when switching days */}
          <Scheduler key={day} day={day} applications={applications} appointments={appointments} />
          <DiscordPanel day={day} messages={discordMessages(day, pings)} canPost={Boolean(process.env.DISCORD_WEBHOOK_URL)} />
        </>
      )}
    </div>
  );
}
