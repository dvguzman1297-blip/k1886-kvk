"use client";

import { useState } from "react";
import { AutoPanel } from "./auto-panel";
import { DiscordPanel } from "./discord-panel";
import { Roster } from "./roster";
import { Scheduler } from "./scheduler";
import { applicantsForSlot } from "@/lib/matching";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

export const TABS = ["Schedule", "Players", "Tools"] as const;
export type Tab = (typeof TABS)[number];

export function CommandCenter({
  day,
  applications,
  appointments,
  autoAssign,
  messages,
  canPost,
  initialTab = "Schedule",
}: {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  autoAssign: boolean;
  messages: string[];
  canPost: boolean;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  // Start on the first window that still has someone waiting.
  const firstOpen = () =>
    TIME_SLOTS.find((s) => applicantsForSlot(applications, s).some((a) => a.requests.some((r) => r.status === "pending"))) ?? "00:00";
  const [selected, setSelected] = useState<{ day: Day; slot: string }>(() => ({ day, slot: firstOpen() }));
  const slot = selected.day === day ? selected.slot : firstOpen();
  const setSlot = (next: string) => setSelected({ day, slot: next });

  const placed = new Set(appointments.map((a) => a.user_id));
  const players = new Set(applications.map((a) => a.user_id));
  const waiting = new Set(applications.filter((a) => a.status === "pending" && !placed.has(a.user_id)).map((a) => a.user_id));
  const total = titlesForDay(day).length * TIME_SLOTS.length;

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-400">
        <span>
          <strong className="text-slate-100 tabular-nums">
            {appointments.length}/{total}
          </strong>{" "}
          windows filled
        </span>
        <span>
          <strong className={cn("tabular-nums", waiting.size ? "text-amber-300" : "text-slate-100")}>{waiting.size}</strong> waiting
        </span>
        <button type="button" className="flex cursor-pointer items-center gap-2 hover:text-slate-200" onClick={() => setTab("Tools")}>
          <span className={autoAssign ? "dot-green" : "dot-amber"} aria-hidden />
          Automatic assignment {autoAssign ? "on" : "frozen"}
        </button>
      </p>

      <div role="tablist" aria-label="Command Center sections" className="flex gap-1 border-b border-slate-800">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`tab-${t}`}
            aria-selected={t === tab}
            aria-controls={`panel-${t}`}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium",
              t === tab ? "border-emerald-400 text-emerald-300" : "border-transparent text-slate-400 hover:text-slate-200",
            )}
          >
            {t}
            {t === "Players" && <span className="ml-1.5 text-xs text-slate-500">{players.size}</span>}
          </button>
        ))}
      </div>

      {/* Panels stay mounted, so switching tabs keeps filters and open lists. */}
      <div role="tabpanel" id="panel-Schedule" aria-labelledby="tab-Schedule" hidden={tab !== "Schedule"}>
        <Scheduler key={day} day={day} applications={applications} appointments={appointments} slot={slot} onSlot={setSlot} />
      </div>
      <div role="tabpanel" id="panel-Players" aria-labelledby="tab-Players" hidden={tab !== "Players"}>
        <Roster
          key={day}
          day={day}
          applications={applications}
          appointments={appointments}
          onShowSlot={(next) => {
            setSlot(next);
            setTab("Schedule");
          }}
        />
      </div>
      <div role="tabpanel" id="panel-Tools" aria-labelledby="tab-Tools" hidden={tab !== "Tools"} className="max-w-3xl space-y-4">
        <AutoPanel key={`auto-${day}`} day={day} enabled={autoAssign} />
        <DiscordPanel key={`discord-${day}`} day={day} messages={messages} canPost={canPost} />
      </div>
    </div>
  );
}
