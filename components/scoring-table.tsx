import { Fragment } from "react";
import { formatPoints } from "@/lib/calculator";
import { prepDayStart } from "@/lib/event";
import { TASK_GROUPS, type Task } from "@/lib/scoring";
import { DAYS } from "@/lib/titles";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

/** One row per item, with troop levels folded into a single row. */
function rows(tasks: Task[]) {
  const troops = tasks.filter((t) => t.per === "troop");
  return tasks
    .filter((t) => t.per !== "troop" || t === troops[0])
    .map((t) =>
      t.per === "troop"
        ? { name: "Training troops", days: t.days, value: `${troops.at(-1)!.points}–${t.points} by troop level` }
        : { name: t.name, days: t.days, value: `${formatPoints(t.points)} per ${t.per === "each" ? "item" : t.per}` },
    );
}

/** Which items score on which day. */
export function ScoringTable() {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">What scores on each preparation day</caption>
        <thead className="bg-slate-950/60 text-xs text-slate-400 uppercase">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Item</th>
            {DAYS.map((d) => (
              <th key={d} className="px-1.5 py-2 text-center font-medium">
                D{d}
                <span className="block text-[10px] text-slate-500">{weekday.format(prepDayStart(d))}</span>
              </th>
            ))}
            <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {TASK_GROUPS.map((group) => (
            <Fragment key={group.title}>
              <tr className="bg-slate-800/40">
                <th scope="rowgroup" colSpan={7} className="px-3 py-1.5 text-left text-xs font-semibold">
                  {group.title}
                </th>
              </tr>
              {rows(group.tasks).map((row) => (
                <tr key={row.name}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {row.name}
                    <span className="block text-xs text-slate-500 sm:hidden">{row.value}</span>
                  </th>
                  {DAYS.map((d) => (
                    <td key={d} className="px-1.5 py-2 text-center">
                      {row.days.includes(d) ? (
                        <>
                          <span aria-hidden className="text-emerald-300">✓</span>
                          <span className="sr-only">scores</span>
                        </>
                      ) : (
                        <span aria-hidden className="text-slate-700">·</span>
                      )}
                    </td>
                  ))}
                  <td className="hidden px-3 py-2 text-right text-slate-400 sm:table-cell">{row.value}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
