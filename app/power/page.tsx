import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PowerDashboard } from "./power-dashboard";
import { RefreshButton } from "./refresh-button";
import { Card } from "@/components/ui/card";
import fileSnapshot from "@/data/power-snapshot.json";
import { getViewer } from "@/lib/auth";
import { KINGDOM } from "@/lib/player";
import { pullState, type PullRow } from "@/lib/powerPull";
import { createAdminClient } from "@/lib/supabase/admin";
import { TOP } from "@/scripts/power-stats.mjs";

export const metadata: Metadata = { title: "Kingdom Power · K1886 Kingdom HQ" };
// A refresh keeps running after the button's request returns.
export const maxDuration = 300;

type Snapshot = { takenAt: string; skipped: string[]; players: { name: string; tag: string; power: number }[] };

const utc = (time: string | number) => `${new Date(time).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The newest pull saved in the database, and the state of the newest attempt. */
async function loadPulls() {
  const admin = createAdminClient();
  if (!admin) return { ready: false, saved: null, latest: null };
  const newest = (columns: string) =>
    admin.from("power_snapshots").select(columns).order("started_at", { ascending: false }).limit(1);
  const [saved, latest] = await Promise.all([
    newest("data").eq("status", "done"),
    newest("status, started_at, finished_at"),
  ]);
  const error = saved.error ?? latest.error;
  // Expected until schema.sql has been re-run.
  if (error) console.error("Could not read power snapshots:", error.message);
  return {
    ready: !error,
    saved: (saved.data as unknown as { data: Snapshot }[] | null)?.[0]?.data ?? null,
    latest: (latest.data as unknown as PullRow[] | null)?.[0] ?? null,
  };
}

export default async function PowerPage() {
  const { user, isAdmin } = await getViewer();
  if (!user || user.is_anonymous) redirect("/login?next=/power");
  if (!isAdmin) return <Card>Kingdom Power is limited to admins.</Card>;

  const { ready, saved, latest } = await loadPulls();
  const { takenAt, skipped, players: all }: Snapshot = saved ?? fileSnapshot;
  // Only these three fields go to the browser.
  const players = all.slice(0, TOP).map(({ name, tag, power }) => ({ name, tag, power }));

  const state = pullState(latest);
  const note = !ready
    ? "Not set up yet: run supabase/schema.sql."
    : state.running
      ? "Takes about 3 minutes. You can leave this page."
      : [state.failed && "The last refresh failed.", state.nextAt && `Available again at ${utc(state.nextAt)}.`]
          .filter(Boolean)
          .join(" ");

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Kingdom Power</h1>
          <p className="text-sm text-slate-400">
            Top {players.length} players of Kingdom {KINGDOM} by personal power · as of {utc(takenAt)}
          </p>
        </div>
        <RefreshButton running={state.running} disabled={!ready || state.nextAt !== null} note={note} />
      </header>
      <PowerDashboard players={players} />
      <p className="text-sm text-slate-500">
        From MightPulse, an unofficial fan site. The list is built from alliance rosters and the top 100 leaderboard, so a
        few players may be missing.
        {skipped.length > 0 && ` Alliances that could not be read: ${skipped.join(", ")}.`}
      </p>
    </div>
  );
}
