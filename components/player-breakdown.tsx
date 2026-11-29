"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ResourceIcon } from "@/components/resource-icon";
import { UpgradePlan } from "@/components/upgrade-plan";
import { POINT_VALUES, RESOURCE_LABELS, formatDuration, formatPoints, pointBreakdown } from "@/lib/calculator";
import { isRanked, troopLabel } from "@/lib/dayResources";
import { isShownItem } from "@/lib/focus";
import { rankScore } from "@/lib/matching";
import { DAY_CONFIG, type Day } from "@/lib/titles";

type Declared = Parameters<typeof pointBreakdown>[0] & {
  calculated_prep_points: number;
  research_speedups_mins?: number;
  troop_level?: number;
  troop_mode?: string | null;
};

interface Props {
  day: Day;
  /** The player's name line. */
  title: ReactNode;
  /** Detail lines under the name. */
  children: ReactNode;
  declared: Declared;
  /** Town Center level from the lookup; used for the Day 1 upgrade plan. */
  tcLevel: number;
  onClose: () => void;
}

/** Popup showing how one player's declared resources add up for a day. */
export function PlayerBreakdown({ day, title, children, declared, tcLevel, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // A click on the dialog element itself is a click on the backdrop.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      aria-labelledby="player-pane-title"
      // A fixed height, so the popup does not jump as its content changes; the body scrolls.
      className="m-auto h-[85dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-200 backdrop:bg-black/60 open:flex open:flex-col"
    >
        <header className="shrink-0 border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-3">
            <h2 id="player-pane-title" className="text-lg font-bold break-all">
              {title}
            </h2>
            <button type="button" aria-label="Close" className="ml-auto cursor-pointer text-xl text-slate-400 hover:text-slate-100" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </div>
          <div className="mt-1 space-y-0.5 text-sm text-slate-400">{children}</div>
        </header>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-4 [scrollbar-color:#334155_transparent] [scrollbar-width:thin]">
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-widest text-slate-500 uppercase">
            KvK potential · Day {day} {DAY_CONFIG[day].focus}
          </h3>
          {declared.troop_level ? <p className="mb-2 text-sm font-semibold text-slate-200">{troopLabel(declared)}</p> : null}
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-slate-500 uppercase">
              <tr className="border-b border-slate-800">
                <th className="py-1.5 text-left font-medium">Used</th>
                <th className="py-1.5 text-right font-medium">Amount</th>
                <th className="py-1.5 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody>
              {pointBreakdown(declared).filter((r) => isShownItem(r.key)).map((r) => (
                <tr key={r.key} className="border-b border-slate-800">
                  <td className="py-2">
                    <ResourceIcon name={r.key} className="mr-1.5 inline size-6 align-middle" />
                    {r.key === "speedups_mins"
                      ? `Speedups, ${POINT_VALUES[r.key]} per min`
                      : `${RESOURCE_LABELS[r.key].label}${isRanked(day, r.key) && POINT_VALUES[r.key] ? ` ×${formatPoints(POINT_VALUES[r.key])}` : ""}`}
                  </td>
                  <td className="py-2 text-right">
                    {r.key === "speedups_mins" ? formatDuration(r.quantity) : formatPoints(r.quantity)}
                  </td>
                  <td className="py-2 text-right">
                    {isRanked(day, r.key) && POINT_VALUES[r.key] ? formatPoints(r.points) : "not ranked"}
                  </td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2" colSpan={2}>
                  Total
                </td>
                <td className="py-2 text-right text-emerald-300">{formatPoints(declared.calculated_prep_points)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Assumes everything declared is spent. Figures are self-reported.
            {day === 4 &&
              ` On Day 4 slots are ranked by speedups × troop level: ${formatPoints(rankScore(declared))}.`}
          </p>
        </section>

        {day === 1 && (
          <UpgradePlan tcLevel={tcLevel} truegold={Number(declared.truegold_count ?? 0)} speedupMins={Number(declared.speedups_mins ?? 0) - Number(declared.research_speedups_mins ?? 0)} />
        )}
      </div>
    </dialog>
  );
}
