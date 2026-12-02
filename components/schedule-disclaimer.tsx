import { cn } from "@/lib/utils";

/** Shown wherever players apply or read the schedule: nothing is final until staff lock it. */
export function ScheduleDisclaimer({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div role="note" className={cn("rounded-lg border border-amber-800/70 bg-amber-950/30 px-3 py-2 text-sm text-amber-200", className)}>
      <p className="font-semibold">Schedules are not final</p>
      <p className={cn("mt-0.5 text-amber-200/80", compact ? "text-xs" : "text-sm")}>
        Applying does not guarantee a time. Appointments are given out by staff once applications are in, highest score first, so a time
        can change or be removed until it is marked 🔒 Locked.
      </p>
    </div>
  );
}
