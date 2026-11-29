import Link from "next/link";
import { OPEN_DAYS } from "@/lib/focus";
import { DAY_CONFIG, type Day } from "@/lib/titles";
import { cn } from "@/lib/utils";

export function DayTabs({ basePath, active }: { basePath: string; active: Day }) {
  if (OPEN_DAYS.length < 2) return null;

  return (
    <nav aria-label="Prep day" className="grid grid-flow-col auto-cols-fr gap-1.5 sm:flex sm:gap-2">
      {OPEN_DAYS.map((day) => (
        <Link
          key={day}
          href={`${basePath}?day=${day}`}
          scroll={false}
          aria-current={day === active ? "page" : undefined}
          className={cn(
            "rounded-lg border px-1 py-2 text-center text-sm sm:min-w-32 sm:px-3 sm:text-left",
            day === active
              ? "border-emerald-500 bg-emerald-950/50 text-emerald-200"
              : "border-slate-800 text-slate-400 hover:bg-slate-800/60",
            DAY_CONFIG[day].titles.length === 0 && "opacity-60",
          )}
        >
          <span className="block font-semibold">Day {day}</span>
          <span className="block truncate text-[11px] sm:hidden">{DAY_CONFIG[day].titles.length ? DAY_CONFIG[day].focus.replace("Construction", "Build") : "No titles"}</span>
          <span className="hidden text-xs sm:block">{DAY_CONFIG[day].titles.length ? DAY_CONFIG[day].focus : "No titles"}</span>
        </Link>
      ))}
    </nav>
  );
}
