"use client";

import { setAutoAssign } from "./actions";
import { useStaffActions } from "./shared";
import { cn } from "@/lib/utils";

/** An on/off switch for automatic assignment, shown next to the Command Center tabs. */
export function AutoToggle({ day, enabled }: { day: number; enabled: boolean }) {
  const { error, pending, run } = useStaffActions();

  function toggle() {
    if (!enabled && !window.confirm("Turn on automatic assignment? Everyone is re-planned now, highest score first, and every change after that re-plans the day. Locked appointments stay.")) {
      return;
    }
    run(() => setAutoAssign(day, !enabled));
  }

  return (
    <div className="ml-auto flex items-center gap-2 pb-1.5">
      {error && (
        <span role="alert" className="text-xs text-red-300">
          {error}
        </span>
      )}
      <span id="auto-toggle-label" className="text-sm text-slate-300">
        Automatic assignment
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby="auto-toggle-label"
        disabled={pending}
        onClick={toggle}
        className={cn(
          "relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:cursor-wait disabled:opacity-60",
          enabled ? "border-emerald-500 bg-emerald-600" : "border-slate-600 bg-slate-800",
        )}
      >
        <span
          aria-hidden
          className={cn("absolute top-0.5 left-0.5 size-4.5 rounded-full bg-white transition-transform", enabled && "translate-x-5")}
        />
      </button>
      <span className={cn("w-7 text-sm font-semibold", enabled ? "text-emerald-300" : "text-slate-400")}>{enabled ? "On" : "Off"}</span>
    </div>
  );
}
