"use client";

import { useState, useSyncExternalStore } from "react";
import { ApplyDialog, type Applicant } from "@/components/apply-dialog";
import { PlayerBreakdown } from "@/components/player-breakdown";
import { ResourceIcon } from "@/components/resource-icon";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import {
  RESOURCE_LABELS,
  formatCompactPoints,
  formatDuration,
  formatPoints,
  summarizeItems,
} from "@/lib/calculator";
import { DAY_RESOURCES, troopLabel } from "@/lib/dayResources";
import { currentSlot } from "@/lib/event";
import { rankScore, scheduleMetrics } from "@/lib/matching";
import { tagText, tcText } from "@/lib/player";
import { TIME_SLOTS } from "@/lib/slots";
import { toLocalTime, zoneName } from "@/lib/timeRange";
import { DAYS, DAY_CONFIG, type Day, type Title } from "@/lib/titles";
import type { ScheduleEntry } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/utils";

interface Props {
  entries: ScheduleEntry[];
  /** Players who applied but hold no slot, per day. Null when the database cannot say. */
  waiting: Record<number, number> | null;
  initialDay: Day;
  applicant: Applicant;
  /** Days whose schedule staff have frozen. */
  frozenDays: number[];
}

const subscribe = () => () => {};
const useUtcOffset = () =>
  useSyncExternalStore(
    subscribe,
    () => -new Date().getTimezoneOffset(),
    () => null,
  );

export function Timetable({ entries, waiting, initialDay, applicant, frozenDays }: Props) {
  const [day, setDay] = useState<Day>(initialDay);
  const [chosenTitle, setTitle] = useState<Title>("Chief Minister");
  const [query, setQuery] = useState("");
  const [assignedOnly, setAssignedOnly] = useState(false);
  const offset = useUtcOffset();
  const [openId, setOpenId] = useState<string | null>(null);
  /** Runs of open slots the viewer has expanded. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const now = useNow();
  const live = now === null ? null : currentSlot(now);
  const open = entries.find((e) => e.appointment_id === openId);

  const { titles, focus } = DAY_CONFIG[day];
  const title = titles.includes(chosenTitle) ? chosenTitle : titles[0];
  // Too many items to fit as columns: they are listed under the player's name instead.
  const items = DAY_RESOURCES[day].items.length > 3 ? [] : DAY_RESOURCES[day].items;
  const listed = items.length === 0 && DAY_RESOURCES[day].items.length > 0;
  const hasSpeedups = DAY_RESOURCES[day].speedups.length > 0;
  const metrics = scheduleMetrics(day, entries);
  const today = entries.filter((e) => e.day_number === day);
  const bySlot = new Map(today.filter((e) => e.assigned_title === title).map((e) => [e.time_slot, e]));

  const needle = query.trim().toLowerCase();
  const matches = (e: ScheduleEntry) => `[${e.alliance_tag}]${e.in_game_name}`.toLowerCase().includes(needle);
  const rows = TIME_SLOTS.map((slot) => ({ slot, entry: bySlot.get(slot) })).filter(({ entry }) =>
    needle ? entry && matches(entry) : !assignedOnly || entry,
  );
  const showLocal = offset !== null && offset !== 0;
  const nowSlot = live?.day === day ? live.slot : null;

  // Three or more open slots in a row fold into one line; the slot in progress always shows.
  type Line = (typeof rows)[number] | { gap: string; from: string; to: string; count: number };
  const lines: Line[] = [];
  for (let i = 0; i < rows.length; ) {
    let end = i;
    while (end < rows.length && !rows[end].entry && rows[end].slot !== nowSlot) end++;
    const key = `${day} ${title} ${rows[i].slot}`;
    if (end - i >= 3 && !expanded.has(key)) {
      lines.push({ gap: key, from: rows[i].slot, to: rows[end - 1].slot, count: end - i });
      i = end;
    } else {
      const stop = Math.max(end, i + 1);
      lines.push(...rows.slice(i, stop));
      i = stop;
    }
  }

  function pickDay(next: Day) {
    setDay(next);
    // Shareable address without reloading the page.
    window.history.replaceState(null, "", `/schedule?day=${next}`);
  }

  return (
    <div className="space-y-4">
      <nav aria-label="Prep day" className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {DAYS.map((d) => {
          const config = DAY_CONFIG[d];
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              onClick={() => pickDay(d)}
              className={cn(
                "cursor-pointer rounded-xl border px-1 py-2 text-center transition-colors sm:px-3 sm:text-left",
                d === day ? "glow-green border-transparent bg-emerald-950/40" : "border-slate-800 bg-slate-900/70 hover:border-slate-600",
                config.titles.length === 0 && "opacity-50",
              )}
            >
              <span className="block text-sm font-semibold sm:text-base">Day {d}</span>
              <span className="block truncate text-[11px] text-emerald-300 sm:hidden">{config.titles.length ? config.focus.replace("Construction", "Build") : "No titles"}</span>
              <span className="hidden text-sm text-emerald-300 sm:block">{config.titles.length ? config.focus : "No titles"}</span>
              <span className="mt-1 hidden text-xs text-slate-400 md:block">
                {config.titles.join(" + ") || "—"}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-stretch">
        {titles.length > 0 && (
          <dl className="order-last grid flex-1 grid-cols-4 gap-1.5 text-center sm:gap-2 lg:order-first">
            <Metric label="Assigned" value={String(metrics.assignedPlayers)} />
            <Metric label="Open slots" value={String(metrics.openSlots)} />
            <Metric label="Waiting" value={waiting ? String(waiting[day] ?? 0) : "—"} />
            <Metric
              label="Points"
              value={formatCompactPoints(metrics.projectedPoints)}
              title={`${formatPoints(metrics.projectedPoints)} projected points from assigned players`}
            />
          </dl>
        )}
        <div className="lg:w-72 lg:[&>button]:h-full">
          <ApplyDialog day={day} applicant={applicant} />
        </div>
      </div>

      {titles.length === 0 ? (
        <Card className="text-center text-sm text-slate-400">Day {day} has no appointment titles.</Card>
      ) : (
        <>
          <p className="text-xs text-slate-500">
            {frozenDays.includes(day)
              ? "This schedule has been finalised by the MOJ."
              : "Provisional: slots are assigned automatically and times can move until locked 🔒 or finalised."}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {titles.length > 1 && (
              <div role="group" aria-label="Title" className="flex rounded-lg border border-slate-700 p-1">
                {titles.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={t === title}
                    onClick={() => setTitle(t)}
                    className={cn(
                      "cursor-pointer rounded-md px-3 py-1.5 text-sm",
                      t === title ? "bg-emerald-500 font-medium text-slate-950" : "text-slate-300 hover:bg-slate-800",
                    )}
                  >
                    {t} · {today.filter((e) => e.assigned_title === t).length}
                  </button>
                ))}
              </div>
            )}
            <Input
              type="search"
              aria-label="Find a player or alliance"
              placeholder="Find a player or alliance"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-40 flex-1 sm:max-w-60"
            />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-400">
              <input type="checkbox" checked={assignedOnly} onChange={(e) => setAssignedOnly(e.target.checked)} className="accent-emerald-500" />
              Assigned only
            </label>
            <span className="text-xs text-slate-500 sm:ml-auto">
              Times in UTC{showLocal && ` · small: your time (${zoneName(offset)})`}
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-800">
            <table className="w-full table-fixed text-sm tabular-nums">
              <caption className="sr-only">
                Day {day} {title} appointments
              </caption>
              <thead className="bg-slate-950/60 text-xs tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="w-16 px-3 py-2 text-left font-medium">Time</th>
                  <th className="px-3 py-2 text-left font-medium">Player</th>
                  <th className="hidden w-20 px-3 py-2 text-center font-medium md:table-cell">TC</th>
                  {items.map((key) => (
                    <th key={key} className="hidden px-3 py-2 text-right font-medium md:table-cell">
                      <span className="inline-flex items-center gap-1.5">
                        <ResourceIcon name={key} className="size-6" />
                        {RESOURCE_LABELS[key].short}
                      </span>
                    </th>
                  ))}
                  {hasSpeedups && (
                    <th className="hidden px-3 py-2 text-right font-medium md:table-cell">
                      <span className="inline-flex items-center gap-1.5">
                        <ResourceIcon name="speedups_mins" className="size-6" />
                        Speedups
                      </span>
                    </th>
                  )}
                  <th className="w-24 px-3 py-2 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {lines.map((line) => {
                  if ("gap" in line) {
                    return (
                      // The same cells as other rows, so columns hidden on phones stay hidden.
                      <tr
                        key={line.gap}
                        onClick={() => setExpanded(new Set(expanded).add(line.gap))}
                        className="cursor-pointer text-slate-500 hover:bg-slate-800/50 hover:text-slate-300"
                      >
                        <td colSpan={2} className="px-3 py-1">
                          <button type="button" aria-expanded={false} className="flex w-full cursor-pointer flex-wrap gap-x-3 py-1.5 text-left">
                            <span className="font-mono">
                              {line.from}–{line.to}
                            </span>
                            <span>{line.count} open slots</span>
                          </button>
                        </td>
                        <td className="hidden md:table-cell" colSpan={items.length + (hasSpeedups ? 2 : 1)} />
                        <td className="px-3 text-right text-xs text-emerald-300">Show</td>
                      </tr>
                    );
                  }
                  const { slot, entry } = line;
                  return (
                  <tr
                    key={slot}
                    onClick={entry && (() => setOpenId(entry.appointment_id))}
                    aria-current={slot === nowSlot ? "time" : undefined}
                    className={cn(
                      entry && "cursor-pointer bg-emerald-950/20 hover:bg-emerald-900/30",
                      slot === nowSlot && "outline outline-emerald-400 -outline-offset-1",
                    )}
                  >
                    <td className={cn("px-3 py-2 font-mono", entry ? "text-slate-200" : "text-slate-600")}>
                      {slot}
                      {slot === nowSlot && <span className="block text-[10px] font-semibold text-emerald-300">NOW</span>}
                      {showLocal && entry && <span className="block text-[10px] text-slate-500">{toLocalTime(slot, offset)}</span>}
                    </td>
                    {entry ? (
                      <>
                        <td className="px-3 py-2">
                          {/* The button is what keyboards reach; the row handles pointer clicks. */}
                          <button type="button" aria-haspopup="dialog" className="cursor-pointer text-left font-semibold break-words hover:underline">
                            <span className="text-slate-400">{tagText(entry.alliance_tag)}</span>
                            {entry.in_game_name}
                            {entry.is_locked && <span title="Locked"> 🔒</span>}
                          </button>
                          <p className={cn("text-xs text-slate-500", !listed && "md:hidden")}>
                            {tcText(entry)} · {summarizeItems(entry, 3)}
                          </p>
                          {entry.troop_level ? <p className="text-xs text-slate-400">{troopLabel(entry)}</p> : null}
                        </td>
                        <td className="hidden px-3 py-2 text-center text-slate-300 md:table-cell">{tcText(entry)}</td>
                        {items.map((key) => (
                          <td key={key} className="hidden px-3 py-2 text-right text-slate-300 md:table-cell">
                            {formatPoints(entry[key])}
                          </td>
                        ))}
                        {hasSpeedups && (
                          <td className="hidden px-3 py-2 text-right text-slate-300 md:table-cell">
                            {formatDuration(entry.speedups_mins)}
                          </td>
                        )}
                        <td
                          className="px-3 py-2 text-right font-semibold text-emerald-300"
                          title={`${formatPoints(rankScore(entry))} points`}
                        >
                          {formatCompactPoints(rankScore(entry))}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-slate-600">— open —</td>
                        <td className="hidden md:table-cell" colSpan={items.length + (hasSpeedups ? 2 : 1)} />
                        <td />
                      </>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-slate-500">
                {needle ? "No assigned player matches that search." : "Nobody is assigned yet."}
              </p>
            )}
          </div>
        </>
      )}

      {open && (
        <PlayerBreakdown
          key={open.appointment_id}
          day={day}
          declared={open}
          tcLevel={open.tc_level}
          onClose={() => setOpenId(null)}
          title={
            <>
              {tagText(open.alliance_tag)}
              {open.in_game_name}
            </>
          }
        >
          <p>{tcText(open)}</p>
          <p className="text-emerald-300">
            Assigned {open.assigned_title} at {open.time_slot} UTC
            {showLocal && ` (${toLocalTime(open.time_slot, offset)} your time)`}
          </p>
        </PlayerBreakdown>
      )}
    </div>
  );
}

function Metric({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title} className="flex flex-col-reverse justify-center rounded-xl border border-slate-800 bg-slate-900/70 py-2">
      <dt className="text-[10px] text-slate-500 uppercase sm:text-xs">{label}</dt>
      <dd className="text-lg font-bold text-emerald-300 tabular-nums sm:text-xl">{value}</dd>
    </div>
  );
}
