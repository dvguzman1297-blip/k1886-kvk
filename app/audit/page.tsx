import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getViewer } from "@/lib/auth";
import { publicError } from "@/lib/publicError";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit Log · K1886 Kingdom HQ" };

const SHOWN = 200;

type Entry = { id: number; at: string; actor: string; actor_role: string; action: string; details: string };

export default async function AuditPage() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  const { user, isAdmin } = await getViewer();
  if (!user || user.is_anonymous) redirect("/login?next=/audit");
  if (!isAdmin) return <Card>The Audit Log is limited to admins.</Card>;

  const supabase = await createClient();
  // Row-level security also limits this to admins.
  const { data, error } = await supabase.from("audit_log").select("*").order("id", { ascending: false }).limit(SHOWN);
  const entries = (data ?? []) as Entry[];

  return (
    <div className="space-y-4">
      <AutoRefresh />
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">Audit Log</h1>
        <p className="text-sm text-slate-400">What staff and admins did, newest first · latest {SHOWN} · times in UTC</p>
      </header>
      {error ? (
        <Card className="text-sm text-red-300">{publicError(error)}</Card>
      ) : entries.length === 0 ? (
        <Card className="text-center text-sm text-slate-500">Nothing has been recorded yet.</Card>
      ) : (
        <Card>
          <ul className="divide-y divide-slate-800">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-col gap-1 py-2.5 text-sm sm:flex-row sm:gap-4">
                <time dateTime={e.at} className="shrink-0 font-mono text-xs text-slate-500 sm:w-36 sm:pt-0.5">
                  {new Date(e.at).toISOString().slice(0, 16).replace("T", " ")}
                </time>
                <div className="min-w-0 flex-1">
                  <p className="break-words">
                    <span className="font-semibold text-slate-100">{e.action}</span>
                    {e.details && <span className="text-slate-300"> · {e.details}</span>}
                  </p>
                  <p className="text-xs break-all text-slate-500">
                    {e.actor} <Badge tone={e.actor_role === "admin" ? "green" : "neutral"}>{e.actor_role}</Badge>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
