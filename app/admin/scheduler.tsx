"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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

const FILTERS = ["All times", "Assigned", "Requested"] as const;
type Filter = (typeof FILTERS)[number];

const details = (app: ApplicationWithProfile) =>
  [tagText(app.profiles.alliance_tag).trim(), tcText(app.profiles), troopLabel(app)].filter(Boolean).join(" · ");

export function Scheduler({ day, applications, appointments, slot, onSlot }: Props) {
  const titles = titlesForDay(day);
  /** user_id of the player shown in the popup. */
  const [detail, setDetail] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("All times");
  const { error, setError, pending, run, openScreenshot } = useStaffActions();
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const appById = useMemo(() => new Map(applications.map((a) => [a.id, a])), [applications]);
  const holder = useMemo(() => new Map(appointments.map((a) => [`${a.time_slot}|${a.assigned_title}`, a])), [appointments]);
  const seated = new Set(appointments.map((a) => a.user_id));

  /** Per window: who asked, and how many of them hold no slot yet. */
  const windows = TIME_SLOTS.map((time) => {
    const asked = applicantsForSlot(applications, time);
    return {
      time,
      asked: asked.length,
      waiting: asked.filter((a) => !seated.has(a.best.user_id)).length,
      assigned: titles.some((t) => holder.has(`${time}|${t}`)),
    };
  });
  const matches = (w: (typeof windows)[number], f: Filter) => (f === "Assigned" ? w.assigned : f === "Requested" ? w.asked > 0 : true);
  const shown = windows.filter((w) => matches(w, filter));
  const nextWaiting = [...windows.filter((w) => w.time > slot), ...windows.filter((w) => w.time < slot)].find((w) => w.waiting > 0);
  const index = TIME_SLOTS.indexOf(slot);

  // Keeps the chosen time visible in the list, without scrolling the page.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top + row.offsetHeight > box.clientHeight) box.scrollTop += top - box.clientHeight / 3;
  }, [slot, filter]);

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
  const columns = { gridTemplateColumns: `3.25rem repeat(${titles.length}, minmax(0, 1fr)) 5.5rem` };

  const nameButton = (app: ApplicationWithProfile) => (
    <button
      type="button"
      title="Show details"
      className="cursor-pointer text-left font-semibold break-all text-slate-100 underline-offset-4 hover:text-emerald-300 hover:underline"
      onClick={() => setDetail(app.user_id)}
    >
      {app.profiles.in_game_name}
    </button>
  );

  const applicantRow = (applicant: Applicant, rank?: number) => {
    const { best: app, requests } = applicant;
    const placed = appointments.filter((a) => a.user_id === app.user_id);
    const here = placed.some((a) => a.time_slot === slot);
    const screenshot = requests.find((r) => r.verification_image_url)?.verification_image_url;
    const best = app.user_id === suggestion?.best.user_id;
    return (
      <li key={app.user_id} className={cn("rounded-lg border p-3", best ? "border-emerald-800 bg-emerald-950/20" : "border-slate-800")}>
        <div className="flex items-start gap-3">
          {rank !== undefined && (
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs text-slate-300 tabular-nums">
              {rank}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {nameButton(app)}
              {best && <Badge tone="green">★ Best pick</Badge>}
            </div>
            <p className="text-xs text-slate-400">{details(app)}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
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
          <div className="shrink-0 text-right">
            <p className="font-semibold text-emerald-300 tabular-nums">{formatPoints(rankScore(app))}</p>
            <p className="text-[11px] text-slate-500">score</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* One title per player per window, so someone already seated here gets no buttons. */}
          {here ? (
            <span className="text-xs text-slate-500">Already in this window</span>
          ) : (
            titles.map((t) => {
              const current = holder.get(`${slot}|${t}`);
              if (current?.is_locked) return null;
              return (
                <Button
                  key={t}
                  size="sm"
                  // Solid only for the suggested player, so one action stands out.
                  variant={!current && best ? "default" : "outline"}
                  disabled={pending}
                  onClick={() => assign(requestForTitle(applicant, t), t)}
                >
                  {current ? "Replace" : "Assign"} {t}
                </Button>
              );
            })
          )}
          <span className="ml-auto flex flex-wrap gap-1">
            {screenshot && (
              <Button size="sm" variant="ghost" onClick={() => openScreenshot(screenshot)}>
                Screenshot
              </Button>
            )}
            {app.profiles.player_id && <CopyButton label="Copy ID" text={app.profiles.player_id} />}
            <Button
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(`Reject ${app.profiles.in_game_name} for ${slot} UTC? They will not be seated at this time.`)) return;
                run(() => setApplicationStatus(requests.map((r) => r.id), "rejected", day));
              }}
            >
              Reject
            </Button>
          </span>
        </div>
      </li>
    );
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {detail && detailApplications.length > 0 && (
        <PlayerPane
          key={detail}
          day={day}
          applications={detailApplications}
          appointments={appointments.filter((a) => a.user_id === detail)}
          onClose={() => setDetail(null)}
        />
      )}

      <Card className="p-0 sm:p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 p-3">
          <div role="group" aria-label="Filter times" className="flex rounded-lg border border-slate-700 p-1">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 text-xs sm:text-sm",
                  f === filter ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:text-slate-200",
                )}
              >
                {f} <span className="text-slate-500 tabular-nums">{windows.filter((w) => matches(w, f)).length}</span>
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" className="ml-auto" disabled={!nextWaiting} onClick={() => nextWaiting && selectSlot(nextWaiting.time)}>
            {nextWaiting ? "Next waiting →" : "Nobody waiting"}
          </Button>
        </div>
        <div aria-hidden className="grid gap-2 border-b border-slate-800 px-4 py-2 text-xs font-medium text-slate-500" style={columns}>
          <span>UTC</span>
          {titles.map((t) => (
            <span key={t} className="truncate">
              {t}
            </span>
          ))}
          <span className="text-right">Requests</span>
        </div>
        {/* A scroll box, so the details stay in view beside it (below it on phones). */}
        <ul ref={list} className="max-h-[45vh] overflow-y-auto p-1 lg:max-h-[calc(100dvh-14rem)]">
          {shown.map(({ time, asked, waiting, assigned }) => (
            // A line above each full hour breaks 48 rows into readable pairs.
            <li key={time} className={cn(time.endsWith(":00") && "border-t border-slate-800 first:border-t-0")}>
              <button
                type="button"
                aria-pressed={time === slot}
                onClick={() => selectSlot(time)}
                className={cn(
                  "grid w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-sm",
                  time === slot ? "bg-sky-950/70 ring-1 ring-sky-500 ring-inset" : "hover:bg-slate-800/60",
                )}
                style={columns}
              >
                <span className={cn("font-mono", assigned || asked ? "text-slate-200" : "text-slate-500")}>{time}</span>
                {titles.map((t) => {
                  const appt = holder.get(`${time}|${t}`);
                  const name = appt && appById.get(appt.application_id)?.profiles.in_game_name;
                  return (
                    <span
                      key={t}
                      className={cn(
                        "truncate rounded px-1.5 py-0.5",
                        appt ? "bg-emerald-950/80 font-medium text-emerald-200" : "text-slate-600",
                      )}
                    >
                      <span className="sr-only">{t}: </span>
                      {appt ? `${appt.is_locked ? "🔒 " : ""}${name ?? "Assigned"}` : "Open"}
                    </span>
                  );
                })}
                <span className={cn("text-right text-xs", waiting ? "font-semibold text-amber-300" : "text-slate-500")}>
                  {waiting ? `${waiting} waiting` : asked ? `${asked} asked` : ""}
                </span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No {filter.toLowerCase()} times yet.</li>}
        </ul>
      </Card>

      <div
        ref={panel}
        className="scroll-mt-20 space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
      >
        <section>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold">
              <span className="font-mono">{slot}</span> <span className="text-sm font-normal text-slate-400">UTC</span>
            </h2>
            <div className="flex gap-1">
              <Button size="sm" variant="outline" aria-label="Earlier time" disabled={index <= 0} onClick={() => selectSlot(TIME_SLOTS[index - 1]!)}>
                ←
              </Button>
              <Button size="sm" variant="outline" aria-label="Later time" disabled={index >= TIME_SLOTS.length - 1} onClick={() => selectSlot(TIME_SLOTS[index + 1]!)}>
                →
              </Button>
            </div>
          </div>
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
                  <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">{t}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {app ? nameButton(app) : <span className="font-semibold text-slate-500">{appt ? "Assigned" : "Open"}</span>}
                    {appt?.is_locked && <Badge>🔒 Locked</Badge>}
                    {appt?.source === "manual" && <Badge tone="amber">Set by staff</Badge>}
                    {appt && !applications.some((a) => a.user_id === appt.user_id && a.time_slot === appt.time_slot) && (
                      <Badge tone="amber">Not a time they chose</Badge>
                    )}
                  </div>
                  {app && <p className="text-xs text-slate-400">{details(app)}</p>}
                  {!appt && (
                    <p className="text-xs text-slate-500">{ranked.length ? "Assign someone from the list below." : "Nobody asked for this time."}</p>
                  )}
                  {appt && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setAppointmentLock(appt.id, !appt.is_locked, day))}>
                        {appt.is_locked ? "Unlock" : "Lock"}
                      </Button>
                      {app && <CopyButton label="Copy ping" text={pingLine({ ...app.profiles, assigned_title: t, time_slot: slot })} />}
                      {app?.profiles.player_id && <CopyButton label="Copy Player ID" text={app.profiles.player_id} />}
                      <Button
                        size="sm"
                        variant="destructive"
                        className="ml-auto"
                        disabled={pending || appt.is_locked}
                        title={appt.is_locked ? "Unlock first" : undefined}
                        onClick={() => {
                          if (window.confirm(`Remove ${app?.profiles.in_game_name ?? "this player"} from ${slot} UTC?`)) {
                            run(() => removeAppointment(appt.id, day));
                          }
                        }}
                      >
                        Remove
                      </Button>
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
          <ul className="space-y-2">{ranked.map((a, i) => applicantRow(a, i + 1))}</ul>
        </section>

        {nearby.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-slate-300">Asked for 30 minutes either side · {nearby.length}</summary>
            <ul className="mt-3 space-y-2">{nearby.map((a) => applicantRow(a))}</ul>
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
