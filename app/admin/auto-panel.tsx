"use client";

import { useState, useTransition } from "react";
import { runAutoAssignNow, setAutoAssign, type ActionResult } from "./actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export function AutoPanel({ day, enabled }: { day: number; enabled: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.error);
      } catch {
        setError("Could not reach the server. Try again.");
      }
    });
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <CardTitle className="mb-0">Automatic assignment</CardTitle>
        <Badge tone={enabled ? "green" : "amber"}>{enabled ? "On" : "Frozen"}</Badge>
        <div className="ml-auto flex gap-2">
          <Button size="sm" disabled={pending || !enabled} onClick={() => run(() => runAutoAssignNow(day))}>
            Run now
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setAutoAssign(day, !enabled))}>
            {enabled ? "Freeze schedule" : "Turn automatic back on"}
          </Button>
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-400">
        {enabled
          ? "Highest points are seated first, one slot per player, at the times they chose. If those are all taken by higher scores, the player is pushed to a later slot, moving lower scorers along. Times can move with each application; your own assignments, locked slots and started slots never do."
          : "Nothing changes on its own. New applicants wait until you assign them or turn automatic assignment back on."}
      </p>
      <p className="mt-1 text-xs text-slate-500">To keep a player out, use Reject: a removed player can be seated again.</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </Card>
  );
}
