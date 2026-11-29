"use client";

import { currentSlot, formatUtc, prepDayStart } from "@/lib/event";
import { OPEN_DAYS, isOpenDay } from "@/lib/focus";
import { tagText } from "@/lib/player";
import { titlesForDay } from "@/lib/titles";
import type { ScheduleEntry } from "@/lib/types";
import { useNow } from "@/lib/useNow";

const name = (e: ScheduleEntry) => `${tagText(e.alliance_tag)}${e.in_game_name}`;

/** A slim strip saying who holds a title in this half hour, and who is next. */
export function ActiveAppointment({ entries }: { entries: ScheduleEntry[] }) {
  const now = useNow();
  if (now === null) return null;

  const current = currentSlot(now);
  let content;
  if (!current) {
    content = (
      <p className="text-slate-400">
        {now < prepDayStart(OPEN_DAYS[0]!)
          ? `No appointment is active yet. Day ${OPEN_DAYS[0]} starts ${formatUtc(prepDayStart(OPEN_DAYS[0]!))}.`
          : "Preparation has finished."}
      </p>
    );
  } else if (!isOpenDay(current.day) || titlesForDay(current.day).length === 0) {
    content = <p className="text-slate-400">No castle appointments on Day {current.day}.</p>;
  } else {
    const today = entries.filter((e) => e.day_number === current.day);
    // "HH:MM" strings sort in time order.
    const next = today.filter((e) => e.time_slot > current.slot).sort((a, b) => a.time_slot.localeCompare(b.time_slot))[0];
    content = (
      <>
        {titlesForDay(current.day).map((title) => {
          const holder = today.find((e) => e.time_slot === current.slot && e.assigned_title === title);
          return (
            <p key={title}>
              <span className="text-slate-400">{title}: </span>
              {holder ? <span className="font-semibold text-emerald-300">{name(holder)}</span> : <span className="text-slate-500">open</span>}
            </p>
          );
        })}
        {next && (
          <p className="text-xs text-slate-500">
            Next: {name(next)} at {next.time_slot} UTC
          </p>
        )}
      </>
    );
  }

  return (
    <section
      aria-label="On duty now"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2 text-sm"
    >
      <h2 className="text-xs font-semibold tracking-widest text-slate-500 uppercase">
        Now{current && ` · Day ${current.day} · ${current.slot} UTC`}
      </h2>
      {content}
    </section>
  );
}
