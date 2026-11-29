"use client";

import { useState, useTransition } from "react";
import { getScreenshotUrl } from "./actions";
import { PlayerPane } from "./player-pane";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { formatPoints, speedupSummary, summarizeItems } from "@/lib/calculator";
import { dayTypes } from "@/lib/dayResources";
import { rankApplicants } from "@/lib/matching";
import { tagText, tcText } from "@/lib/player";
import type { Day } from "@/lib/titles";
import type { ApplicationWithProfile } from "@/lib/types";

/** Days without titles: what each player says they will spend, highest points first. */
export function Declarations({ day, applications }: { day: Day; applications: ApplicationWithProfile[] }) {
  const [detail, setDetail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const ranked = rankApplicants(applications);
  const open = applications.filter((a) => a.user_id === detail);

  function openScreenshot(path: string) {
    // Open synchronously so popup blockers allow it, then point it at the signed URL.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      const { url, error } = await getScreenshotUrl(path);
      if (url && tab) tab.location.href = url;
      else {
        tab?.close();
        setError(error ?? "Allow pop-ups to view screenshots.");
      }
    });
  }

  return (
    <Card>
      <CardTitle>
        Day {day} declared resources · {ranked.length} player{ranked.length === 1 ? "" : "s"}
      </CardTitle>
      <p className="mb-3 text-sm text-slate-400">No titles or time slots on this day.</p>
      {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
      <ul className="space-y-2">
        {ranked.map((app, i) => (
          <li key={app.id} className="rounded-lg border border-slate-800 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-500">#{i + 1}</span>
              <button
                type="button"
                title="Show details"
                className="cursor-pointer text-left font-semibold break-all underline decoration-slate-500 decoration-dotted underline-offset-4 hover:text-emerald-300"
                onClick={() => setDetail(app.user_id)}
              >
                {app.profiles.in_game_name}
              </button>
              <span className="text-xs text-slate-400">
                {[tagText(app.profiles.alliance_tag), tcText(app.profiles), app.profiles.player_id && `ID ${app.profiles.player_id}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {!app.profiles.verified && <Badge tone="red">ID not checked</Badge>}
              {app.verification_image_url && (
                <button
                  type="button"
                  className="cursor-pointer text-xs text-sky-300 underline"
                  onClick={() => openScreenshot(app.verification_image_url!)}
                >
                  Screenshot
                </button>
              )}
              <span className="ml-auto font-semibold text-emerald-300 tabular-nums">{formatPoints(app.calculated_prep_points)}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{summarizeItems(app, 20)}</p>
            {app.speedups_mins > 0 && (
              <p className="text-xs text-slate-500">Speedups: {speedupSummary(app, dayTypes(day))}</p>
            )}
          </li>
        ))}
      </ul>
      {ranked.length === 0 && <p className="text-sm text-slate-500">Nobody has sent resources yet.</p>}
      {open.length > 0 && <PlayerPane day={day} applications={open} appointments={[]} onClose={() => setDetail(null)} />}
    </Card>
  );
}
