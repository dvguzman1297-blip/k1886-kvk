"use client";

import { useMemo, useRef, useState } from "react";
import { assignAppointment, removeAppointment, setApplicationStatus, setAppointmentLock } from "./actions";
import { PlayerPane } from "./player-pane";
import { SHORT, playerFlags, useStaffActions } from "./shared";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPoints } from "@/lib/calculator";
import { troopLabel } from "@/lib/dayResources";
import { pingLine } from "@/lib/discord";
import { adjacentApplicants, applicantsForSlot, rankScore, requestForTitle, suggestedApplicant, type Applicant } from "@/lib/matching";
import { tagText, tcText } from "@/lib/player";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day, type Title } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  /** The selected window, owned by the parent so other tabs can jump to one. */
  slot: string;
  onSlot: (slot: string) => void;
}

const quiet = "cursor-pointer text-xs underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50";

export function Scheduler({ day, applications, appointments, slot, onSlot }: Props) {
  const titles = titlesForDay(day);
  /** user_id of the player shown in the popup. */
  const [detail, setDetail] = useState<string | null>(null);
  const { error, setError, pending, run, openScreenshot } = useStaffActions();
  const panel = useRef<HTMLDivElement>(null);

  const appById = useMemo(() => new Map(applications.map((a) => [a.id, a])), [applications]);
  const holder = useMemo(() => new Map(appointments.map((a) => [`${a.time_slot}|${a.assigned_title}`, a])), [appointments]);

  function assign(app: ApplicationWithProfile, title: Title) {
    const current = holder.get(`${slot}|${title}`);
    const name = app.profiles.in_game_name;
    if (current) {
      const other = appById.get(current.application_id)?.profiles.in_game_name ?? "the current holder";
      if (!window.confirm(`Replace ${other} with ${name} as ${title} at ${slot} UTC?`)) return;
    }
    const existing = appointments.find((a) => a.application_id === app.id);
    if (existing && !(existing.time_slot === slot && existing.assigned_title === title)) {
      if (!window.confirm(`Move ${name} from ${existing.assigned_title} ${existing.time_slot} UTC to ${title} ${slot} UTC?`)) return;
    }
    run(() => assignAppointment(app.id, slot, title, Boolean(current), day));
  }

  function selectSlot(next: string) {
    onSlot(next);
    setError(null);
    // On narrow screens the panel is below the list.
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ behavior: "smooth" });
  }

  const ranked = applicantsForSlot(applications, slot);
  const nearby = adjacentApplicants(applications, slot);
  const rejected = applications.filter((a) => a.time_slot === slot && a.status === "rejected");
  const suggestion = suggestedApplicant(applications, appointments, slot);
  const detailApplications = detail ? applications.filter((a) => a.user_id === detail) : [];

  const nameButton = (app: ApplicationWithProfile) => (
    <button type="button" title="Show details" className="cursor-pointer text-left font-semibold break-all hover:text-emerald-300" onClick={() => setDetail(app.user_id)}>
      {app.profiles.in_game_name}
    </button>
  );

  const applicantRow = (applicant: Applicant, rank?: number) => {
    const { best: app, requests } = applicant;
    const placed = appointments.filter((a) => a.user_id === app.user_id);
    const here = placed.some((a) => a.time_slot === slot);
    const screenshot = requests.find((r) => r.verification_image_url)?.verification_image_url;
    return (
      <li key={app.user_id} className="py-3 first:pt-0 last:pb-0">
        <div className="flex items-baseline gap-2">
          {rank !== undefined && <span className="w-6 shrink-0 font-mono text-xs text-slate-500">{rank}</span>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {nameButton(app)}
              <span className="text-xs text-slate-500">
                {[tagText(app.profiles.alliance_tag).trim(), tcText(app.profiles), troopLabel(app)].filter(Boolean).join(" · ")}
              </span>
              {app.user_id === suggestion?.best.user_id && <Badge tone="green">★ Best pick</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
              {placed.map((p) => (
                <Badge key={p.id} tone="green">
                  Has {SHORT[p.assigned_title]} {p.time_slot}
                </Badge>
              ))}
              {playerFlags(applications, app.user_id).map((f) => (
                <Badge key={f.label} tone={f.tone}>
                  {f.label}
                </Badge>
              ))}
            </div>
          </div>
          <span className="shrink-0 font-semibold text-emerald-300 tabular-nums">{formatPoints(rankScore(app))}</span>
        </div>
        <div className={cn("mt-2 flex flex-wrap items-center gap-2", rank !== undefined && "pl-8")}>
          {/* One title per player per window, so someone already seated here gets no buttons. */}
          {!here &&
            titles.map((t) => {
              const current = holder.get(`${slot}|${t}`);
              if (current?.is_locked) return null;
              return (
                <Button
                  key={t}
                  size="sm"
                  // Solid only for the suggested player, so one action stands out.
                  variant={!current && app.user_id === suggestion?.best.user_id ? "default" : "outline"}
                  disabled={pending}
                  onClick={() => assign(requestForTitle(applicant, t), t)}
                >
                  {current ? "Replace" : "Assign"} {titles.length > 1 ? SHORT[t] : ""}
                </Button>
              );
            })}
          {app.profiles.player_id && <CopyButton label="Copy ID" text={app.profiles.player_id} />}
          <span className="ml-auto flex gap-4">
            {screenshot && (
              <button type="button" className={cn(quiet, "text-sky-300")} onClick={() => openScreenshot(screenshot)}>
                Screenshot
              </button>
            )}
            <button
              type="button"
              disabled={pending}
              className={cn(quiet, "text-slate-400 hover:text-red-300")}
              onClick={() => {
                if (!window.confirm(`Reject ${app.profiles.in_game_name} for ${slot} UTC? They will not be seated at this time.`)) return;
                run(() => setApplicationStatus(requests.map((r) => r.id), "rejected", day));
              }}
            >
              Reject
            </button>
          </span>
        </div>
      </li>
    );
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {detail && detailApplications.length > 0 && (
        <PlayerPane
          key={detail}
          day={day}
          applications={detailApplications}
          appointments={appointments.filter((a) => a.user_id === detail)}
          onClose={() => setDetail(null)}
        />
      )}

      {/* All 48 windows on wide screens; a scroll box on phones so the panel below stays within reach. */}
      <Card className="max-h-[45vh] overflow-y-auto p-1 sm:p-1 lg:max-h-none">
        <ul className="divide-y divide-slate-800/60">
          {TIME_SLOTS.map((s) => {
            const waiting = applicantsForSlot(applications, s).filter((a) => a.requests.some((r) => r.status === "pending")).length;
            return (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={s === slot}
                  onClick={() => selectSlot(s)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-left text-sm",
                    s === slot ? "bg-sky-950/60 ring-1 ring-sky-500" : "hover:bg-slate-800/60",
                  )}
                >
                  <span className="w-11 shrink-0 font-mono text-slate-400">{s}</span>
                  <span className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-2">
                    {titles.map((t) => {
                      const appt = holder.get(`${s}|${t}`);
                      const name = appt && appById.get(appt.application_id)?.profiles.in_game_name;
                      return (
                        <span key={t} className={cn("truncate", appt ? "text-slate-100" : "text-slate-600")}>
                          {titles.length > 1 && <span className="mr-1 text-[10px] text-slate-500">{SHORT[t]}</span>}
                          {appt ? `${appt.is_locked ? "🔒 " : ""}${name ?? "Assigned"}` : "—"}
                        </span>
                      );
                    })}
                  </span>
                  <span className="w-8 shrink-0 text-right text-xs font-semibold text-amber-300" title={waiting ? `${waiting} waiting` : undefined}>
                    {waiting > 0 && `+${waiting}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <div
        ref={panel}
        className="scroll-mt-20 space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
      >
        <section>
          <h2 className="mb-2 text-lg font-bold">
            <span className="font-mono">{slot}</span> <span className="text-sm font-normal text-slate-400">UTC</span>
          </h2>
          {error && (
            <p role="alert" className="mb-3 rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          )}
          <ul className="space-y-2">
            {titles.map((t) => {
              const appt = holder.get(`${slot}|${t}`);
              const app = appt && appById.get(appt.application_id);
              return (
                <li key={t} className={cn("rounded-lg border p-3", appt ? "border-emerald-800 bg-emerald-950/30" : "border-dashed border-slate-700")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">{t}</span>
                    {app ? nameButton(app) : <span className="font-semibold text-slate-500">{appt ? "Assigned" : "Open"}</span>}
                    {appt?.source === "manual" && <Badge tone="amber">Set by staff</Badge>}
                    {appt && !applications.some((a) => a.user_id === appt.user_id && a.time_slot === appt.time_slot) && (
                      <Badge tone="amber">Not a time they chose</Badge>
                    )}
                  </div>
                  {appt && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setAppointmentLock(appt.id, !appt.is_locked, day))}>
                        {appt.is_locked ? "🔒 Unlock" : "Lock"}
                      </Button>
                      {app && <CopyButton label="Copy ping" text={pingLine({ ...app.profiles, assigned_title: t, time_slot: slot })} />}
                      {app?.profiles.player_id && <CopyButton label="Copy Player ID" text={app.profiles.player_id} />}
                      <button
                        type="button"
                        disabled={pending || appt.is_locked}
                        className={cn(quiet, "ml-auto text-slate-400 hover:text-red-300")}
                        onClick={() => {
                          if (window.confirm(`Remove ${app?.profiles.in_game_name ?? "this player"} from ${slot} UTC?`)) {
                            run(() => removeAppointment(appt.id, day));
                          }
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-widest text-slate-500 uppercase">Asked for this time · {ranked.length}</h3>
          {ranked.length === 0 && <p className="text-sm text-slate-500">Nobody requested this window.</p>}
          <ul className="divide-y divide-slate-800">{ranked.map((a, i) => applicantRow(a, i + 1))}</ul>
        </section>

        {nearby.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-slate-300">Asked for 30 minutes either side · {nearby.length}</summary>
            <ul className="mt-3 divide-y divide-slate-800">{nearby.map((a) => applicantRow(a))}</ul>
          </details>
        )}

        {rejected.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-slate-300">Rejected · {rejected.length}</summary>
            <ul className="mt-3 space-y-2">
              {rejected.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 break-all">
                    {a.profiles.in_game_name} · {SHORT[a.requested_title]} · {formatPoints(rankScore(a))}
                  </span>
                  <Button size="sm" variant="outline" className="ml-auto" disabled={pending} onClick={() => run(() => setApplicationStatus([a.id], "pending", day))}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
