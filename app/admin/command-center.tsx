"use client";

import { useState } from "react";
import { AutoPanel } from "./auto-panel";
import { AutoToggle } from "./auto-toggle";
import { CreateAppointment } from "./create-appointment";
import { DiscordPanel } from "./discord-panel";
import { Requests } from "./requests";
import { Roster } from "./roster";
import { Scheduler } from "./scheduler";
import { applicantsForSlot } from "@/lib/matching";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

const card = "rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-left";

export const TABS = ["Schedule", "Requests", "Players", "Tools"] as const;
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
      <div className="flex justify-end">
        <CreateAppointment key={day} day={day} autoAssign={autoAssign} applications={applications} appointments={appointments} slot={slot} onCreated={setSlot} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className={card}>
          <p className="text-xs text-slate-400">Windows filled</p>
          <p className="text-2xl font-bold text-slate-100 tabular-nums">
            {appointments.length}
            <span className="text-base font-normal text-slate-500"> / {total}</span>
          </p>
          <div aria-hidden className="mt-1 h-1.5 rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${total ? (appointments.length / total) * 100 : 0}%` }} />
          </div>
        </div>
        <button type="button" className={cn(card, "cursor-pointer hover:border-slate-600")} onClick={() => setTab("Players")}>
          <span className="block text-xs text-slate-400">Players waiting</span>
          <span className={cn("block text-2xl font-bold tabular-nums", waiting.size ? "text-amber-300" : "text-slate-100")}>
            {waiting.size}
          </span>
          <span className="block text-xs text-slate-500">of {players.size} who applied</span>
        </button>
        <button type="button" className={cn(card, "col-span-2 cursor-pointer hover:border-slate-600 sm:col-span-1")} onClick={() => setTab("Tools")}>
          <span className="block text-xs text-slate-400">Automatic assignment</span>
          <span className="flex items-center gap-2 text-2xl font-bold text-slate-100">
            <span className={autoAssign ? "dot-green" : "dot-amber"} aria-hidden />
            {autoAssign ? "On" : "Off"}
          </span>
          <span className="block text-xs text-slate-500">Change in Tools</span>
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 border-b border-slate-800">
      <div role="tablist" aria-label="Command Center sections" className="flex gap-1">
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
            {t === "Requests" && <span className="ml-1.5 text-xs text-slate-500">{applications.length}</span>}
            {t === "Players" && <span className="ml-1.5 text-xs text-slate-500">{players.size}</span>}
          </button>
        ))}
      </div>
        <AutoToggle key={day} day={day} enabled={autoAssign} />
      </div>

      {/* Panels stay mounted, so switching tabs keeps filters and open lists. */}
      <div role="tabpanel" id="panel-Schedule" aria-labelledby="tab-Schedule" hidden={tab !== "Schedule"}>
        <Scheduler key={day} day={day} applications={applications} appointments={appointments} slot={slot} onSlot={setSlot} />
      </div>
      <div role="tabpanel" id="panel-Requests" aria-labelledby="tab-Requests" hidden={tab !== "Requests"}>
        <Requests key={day} day={day} applications={applications} appointments={appointments} />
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
