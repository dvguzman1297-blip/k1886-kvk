"use client";

import { useState } from "react";
import { ResourceIcon } from "@/components/resource-icon";
import { Input } from "@/components/ui/form";
import { formatCompactPoints, formatDuration, formatPoints } from "@/lib/calculator";
import { BUILDINGS, MAX_STEP, planUpgrades, stepFromTcLevel, stepLabel } from "@/lib/upgradePlan";

interface Props {
  tcLevel: number;
  truegold: number;
  speedupMins: number;
}

const RESOURCES = ["bread", "wood", "stone", "iron"] as const;
const heading = "mb-2 text-xs font-semibold tracking-widest text-slate-500 uppercase";
const select = "rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm";

/** The label is the tooltip and what screen readers say. */
function Icon({ file, label }: { file: string; label: string }) {
  // Tiny local files, so next/image optimisation would add nothing.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/icons/${file}.png`} alt={label} title={label} className="size-5 object-contain" />;
}

function Amounts({ of }: { of: (key: (typeof RESOURCES)[number]) => number }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {RESOURCES.map((key) => (
        <span key={key} className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950/50 px-1.5 py-0.5 tabular-nums">
          <Icon file={key} label={key[0].toUpperCase() + key.slice(1)} />
          {formatCompactPoints(of(key))}
        </span>
      ))}
    </span>
  );
}

/** What the declared TrueGold and speedups could build. */
export function UpgradePlan({ tcLevel, truegold, speedupMins }: Props) {
  const start = stepFromTcLevel(tcLevel);
  const [levels, setLevels] = useState(() => BUILDINGS.map((b) => (b.name === "War Academy" ? 0 : (start ?? 0))));
  const [speed, setSpeed] = useState("0");
  const [doubleTime, setDoubleTime] = useState(false);

  if (start === null) {
    return (
      <section>
        <h3 className={heading}>Possible upgrades</h3>
        <p className="text-sm text-slate-500">Building costs are only loaded for Town Center TG1 to TG5.</p>
      </section>
    );
  }

  const { upgrades, truegoldLeft, minutesLeft } = planUpgrades({
    levels,
    truegold,
    speedupMins,
    speed: Number(speed) || 0,
    doubleTime,
  });
  const total = (key: (typeof RESOURCES)[number]) => upgrades.reduce((sum, u) => sum + u[key], 0);

  return (
    <section>
      <h3 className={heading}>Possible upgrades</h3>

      <details className="mb-3 rounded-lg border border-slate-800 p-3 text-sm">
        <summary className="cursor-pointer text-slate-300">Adjust levels and speed</summary>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {BUILDINGS.map((b, i) => (
            <label key={b.name} className="flex flex-col gap-1 text-xs text-slate-400">
              {b.name}
              <select
                className={select}
                value={levels[i]}
                onChange={(e) => setLevels(levels.map((l, j) => (j === i ? Number(e.target.value) : l)))}
              >
                {Array.from({ length: MAX_STEP + 1 }, (_, step) => (
                  <option key={step} value={step}>
                    {stepLabel(step)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="flex flex-col gap-1 text-xs text-slate-400">
            Construction speed %
            <Input type="number" min={0} inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" className="accent-emerald-500" checked={doubleTime} onChange={(e) => setDoubleTime(e.target.checked)} />
            Double Time (20% faster)
          </label>
        </div>
      </details>

      {upgrades.length === 0 ? (
        <p className="text-sm text-slate-400">Not enough TrueGold or speedups for another level.</p>
      ) : (
        <>
          <div className="mb-3 rounded-lg bg-slate-800/50 p-3">
          <div className="text-sm">
            <p className="mb-1 font-semibold">Resources needed</p>
            <Amounts of={total} />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
            Left over:
            <span className="inline-flex items-center gap-1">
              <Icon file="truegold" label="TrueGold" />
              {formatPoints(truegoldLeft)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Icon file="general-speedup" label="Speedups" />
              {formatDuration(minutesLeft)}
            </span>
          </p>
          </div>
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-slate-500 uppercase">
              <tr className="border-b border-slate-800">
                <th className="py-1.5 text-left font-medium">Building</th>
                <th className="py-1.5 text-left font-medium">Level</th>
                <th className="py-1.5 text-right font-medium">
                  <ResourceIcon name="truegold_count" className="inline size-5" />
                  <span className="sr-only">TrueGold</span>
                </th>
                <th className="py-1.5 text-right font-medium">
                  <ResourceIcon name="speedups_mins" className="inline size-5" />
                  <span className="sr-only">Speedups</span>
                </th>
              </tr>
            </thead>
            {upgrades.map((u) => (
              <tbody key={u.name} className="border-b border-slate-800">
                <tr>
                  <td className="pt-2">{u.name}</td>
                  <td className="pt-2 whitespace-nowrap">
                    {stepLabel(u.from)} → {stepLabel(u.to)}
                  </td>
                  <td className="pt-2 text-right">{formatPoints(u.truegold)}</td>
                  <td className="pt-2 text-right whitespace-nowrap">{formatDuration(Math.ceil(u.minutes))}</td>
                </tr>
                <tr>
                  <td colSpan={4} className="pb-2 text-xs text-slate-400">
                    <Amounts of={(key) => u[key]} />
                  </td>
                </tr>
              </tbody>
            ))}
          </table>
        </>
      )}

      <p className="mt-2 text-xs text-slate-500">
        An estimate. Starts every building at the Town Center level (War Academy at TG 1) until adjusted, upgrades them in
        turn, and does not check building prerequisites. Costs from{" "}
        <a className="underline" href="https://kingshotbattlemaster.com/buildings/town-center" target="_blank" rel="noreferrer">
          Kingshot Battlemaster
        </a>
        .
      </p>
    </section>
  );
}
