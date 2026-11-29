"use client";

import { useState, useTransition } from "react";
import { refreshPower } from "./actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { Button } from "@/components/ui/button";

/** `note` explains why the button is off, or what happened last time. */
export function RefreshButton({ running, disabled, note }: { running: boolean; disabled: boolean; note: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const busy = pending || running;

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      {running && <AutoRefresh seconds={15} />}
      <Button disabled={busy || disabled} onClick={() => start(async () => setError((await refreshPower()).error ?? ""))}>
        {busy ? "Refreshing rankings…" : "Refresh power rankings"}
      </Button>
      <p role={error ? "alert" : "status"} className={error ? "text-xs text-red-300" : "text-xs text-slate-500"}>
        {error || note}
      </p>
    </div>
  );
}
