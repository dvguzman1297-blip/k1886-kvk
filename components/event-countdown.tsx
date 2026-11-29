"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatPoints } from "@/lib/calculator";
import { BATTLE_START, PREP_START, countdownParts, formatUtc, prepDayStart, statusAt } from "@/lib/event";
import { DAILY_REWARDS, DAY_SUMMARY, EVENT_DAYS, tasksForDay } from "@/lib/scoring";
import { isOpenDay } from "@/lib/focus";
import { DAYS, DAY_CONFIG, type Day } from "@/lib/titles";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/utils";

const card = "rounded-xl border border-slate-800 bg-slate-900/70 p-3 sm:p-4";
const localTime = (time: number) =>
  new Date(time).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });

export function EventCountdown() {
  const now = useNow();
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3">
      <Phase name="Preparation phase" now={now} start={PREP_START} end={prepDayStart(6)} tone="text-teal-300" />
      <Phase name="Battle phase" now={now} start={BATTLE_START} end={Number.POSITIVE_INFINITY} tone="text-red-400" />
    </div>
  );
}

function Phase({ name, now, start, end, tone }: { name: string; now: number | null; start: number; end: number; tone: string }) {
  const status = now === null ? "upcoming" : statusAt(now, start, end);
  // Counts to the start, then (if there is a known end) to the end.
  const target = status === "now" ? end : start;
  const counting = status !== "done" && Number.isFinite(target);
  const parts = countdownParts(counting && now !== null ? target - now : 0);

  return (
    <section aria-label={name} className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
          {name}
          {status === "now" && <span className="text-emerald-300"> · time left</span>}
        </h2>
        <p className={cn("font-mono text-[11px] font-semibold uppercase sm:text-xs sm:tracking-wide", tone)}>{formatUtc(start)}</p>
      </div>
      {now !== null && <p className="text-[11px] text-slate-500 sm:text-right sm:text-xs">Your time: {localTime(start)}</p>}
      {counting ? (
        <div role="timer" className="mt-1 flex gap-2 sm:gap-4">
          {Object.entries(parts).map(([unit, value]) => (
            <p key={unit} className="text-center">
              <span className="block text-xl font-bold tabular-nums sm:text-3xl">
                {now === null ? "--" : unit === "days" ? value : String(value).padStart(2, "0")}
              </span>
              <span className="text-[9px] text-slate-500 uppercase sm:text-[10px] sm:tracking-widest">{unit}</span>
            </p>
          ))}
        </div>
      ) : (
        <p className="text-xl font-bold sm:text-3xl">{status === "done" ? "Finished" : "Underway"}</p>
      )}
    </section>
  );
}

/** One column per prep day; each day's full summary opens in a popup. */
export function DailyGuide() {
  const now = useNow();
  const [openDay, setOpenDay] = useState<Day | null>(null);
  const columns = useRef<HTMLElement>(null);
  const liveDay = now === null ? undefined : DAYS.find((d) => statusAt(now, prepDayStart(d), prepDayStart(d + 1)) === "now");

  // On phones the days sit side by side: start the swipe at today.
  useEffect(() => {
    const row = columns.current;
    const today = row?.querySelector<HTMLElement>("[aria-current=date]");
    if (row && today) row.scrollLeft = today.offsetLeft - row.offsetLeft;
  }, [liveDay]);

  return (
    <section
      ref={columns}
      aria-label="Daily guide"
      className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 md:grid-cols-3 xl:grid-cols-5"
    >
      {DAYS.map((day) => {
        const status = now === null ? "upcoming" : statusAt(now, prepDayStart(day), prepDayStart(day + 1));
        const event = EVENT_DAYS[day];
        const summary = DAY_SUMMARY[day];
        return (
          <article
            key={day}
            aria-label={`Day ${day}`}
            aria-current={status === "now" ? "date" : undefined}
            className={cn(
              // From tablet width up, subgrid lines the six parts up across columns.
              "flex w-[84%] shrink-0 snap-start flex-col gap-3 rounded-xl border p-3 sm:row-span-6 sm:grid sm:w-auto sm:grid-rows-subgrid",
              status === "now" ? "glow-green border-transparent bg-emerald-950/30" : "border-slate-800 bg-slate-900/70",
              status === "done" && "opacity-50",
            )}
          >
            <header className="border-b border-slate-800 pb-2 text-center">
              <p aria-hidden className="text-2xl">{summary.emoji}</p>
              <p className="text-xs text-slate-400">
                Day {day} · {formatUtc(prepDayStart(day)).split(", ").slice(0, 2).join(", ")}
                {status === "now" && <span className="ml-1 font-semibold tracking-widest text-emerald-300 uppercase">Live</span>}
              </p>
              <h2 className="font-semibold">{event.name}</h2>
            </header>

            <ul aria-label="Headline items" className="flex flex-wrap content-start justify-center gap-1">
              {summary.highlights.map(({ icon, label }) => (
                <li key={icon} title={label} className="rounded-md border border-slate-700 bg-slate-950/50 p-1">
                  {/* Tiny local files, so next/image optimisation would add nothing. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/icons/${icon}.png`} alt={label} className="size-8 object-contain" />
                </li>
              ))}
            </ul>

            <div>
              <Block label="Best to upgrade">
                <ul className="list-disc space-y-1 pl-4">
                  {summary.best.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Block>
            </div>

            <div>
            <Block label="Kingdom buffs">
              <p>{summary.kingdomBuff ?? "None scheduled"}</p>
            </Block>
            </div>
            <div>
              <Block label="Minister appointments">
                {summary.ministers.length ? summary.ministers.map((m) => <p key={m}>{m}</p>) : <p>None</p>}
                {isOpenDay(day) && (
                  <Link href={`/schedule?day=${day}`} className="mt-1 inline-block text-emerald-300 underline">
                    Day {day} timetable
                  </Link>
                )}
              </Block>
            </div>

            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpenDay(day)}
              className="mt-auto cursor-pointer rounded-md border border-slate-700 py-2 text-xs font-semibold text-emerald-300 hover:border-slate-500"
            >
              Show summary
            </button>
          </article>
        );
      })}
      {openDay && <DaySummary day={openDay} onClose={() => setOpenDay(null)} />}
    </section>
  );
}

function DaySummary({ day, onClose }: { day: Day; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const event = EVENT_DAYS[day];

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // A click on the dialog element itself is a click on the backdrop.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      aria-labelledby="day-summary-title"
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-200 backdrop:bg-black/60 open:flex open:flex-col"
    >
      <header className="flex items-start gap-3 border-b border-slate-800 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 id="day-summary-title" className="font-semibold">
            Day {day} · <span className="text-emerald-300">{event.name}</span>
          </h2>
          <p className="text-xs text-slate-500">{formatUtc(prepDayStart(day))}</p>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
          className="-mt-1 cursor-pointer text-2xl text-slate-400 hover:text-slate-100"
        >
          ×
        </button>
      </header>

      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        <Block label="Milestones">
          <p className="tabular-nums">{event.milestones.map(formatPoints).join(" · ")}</p>
        </Block>
        <Block label="Quickest to milestone 3">
          <p>{event.quickest}</p>
        </Block>
        <Block label="Milestone rewards">
          <p>
            {DAILY_REWARDS}
            {event.extraReward && `, plus ${event.extraReward}`}.
          </p>
        </Block>
        <Block label="What scores">
          <ul>
            {tasksForDay(day).map((t) => (
              <li key={t.name} className="flex justify-between gap-2 border-b border-slate-800 py-1">
                <span>{t.name}</span>
                <span className="shrink-0 text-right text-slate-400 tabular-nums">
                  {formatPoints(t.points)}
                  {t.per !== "each" && ` / ${t.per}`}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      </div>
    </dialog>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="text-xs text-slate-300">
      <h3 className="mb-0.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">{label}</h3>
      {children}
    </div>
  );
}
