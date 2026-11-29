"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  assignAppointment,
  getScreenshotUrl,
  removeAppointment,
  setApplicationStatus,
  setAppointmentLock,
  type ActionResult,
} from "./actions";
import { CopyButton } from "./discord-panel";
import { PlayerPane } from "./player-pane";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { formatCompactPoints, formatPoints, speedupSummary, summarizeItems } from "@/lib/calculator";
import { dayTypes, troopLabel } from "@/lib/dayResources";
import { pingLine } from "@/lib/discord";
import { tagText, tcText } from "@/lib/player";
import { adjacentApplicants, applicantsForSlot, rankScore, requestForTitle, suggestedApplicant, type Applicant } from "@/lib/matching";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day, type Title } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
}

const SHORT: Record<Title, string> = { "Chief Minister": "CM", "Noble Advisor": "NA" };

export function Scheduler({ day, applications, appointments }: Props) {
  const titles = titlesForDay(day);
  const [slot, setSlot] = useState(
    () => TIME_SLOTS.find((s) => applicantsForSlot(applications, s).some((a) => a.requests.some((r) => r.status === "pending"))) ?? "00:00",
  );
  const [error, setError] = useState<string | null>(null);
  /** user_id of the player shown in the side pane. */
  const [detail, setDetail] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);

  const appById = useMemo(() => new Map(applications.map((a) => [a.id, a])), [applications]);
  const holder = useMemo(
    () => new Map(appointments.map((a) => [`${a.time_slot}|${a.assigned_title}`, a])),
    [appointments],
  );

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.error);
      } catch {
        setError("Could not reach the server. Try again.");
      }
    });
  }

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

  function openScreenshot(path: string) {
    // Open synchronously so popup blockers allow it, then point it at the signed URL.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      const { url, error } = await getScreenshotUrl(path);
      if (url && tab) tab.location.href = url;
      else {
        tab?.close();
        setError(error ?? "Allow pop-ups to view screenshots.");
      }
    });
  }

  function selectSlot(next: string) {
    setSlot(next);
    setError(null);
    // On narrow screens the panel is below the grid.
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ behavior: "smooth" });
  }

  const ranked = applicantsForSlot(applications, slot);
  const nearby = adjacentApplicants(applications, slot);
  const rejected = applications.filter((a) => a.time_slot === slot && a.status === "rejected");
  const suggestion = suggestedApplicant(applications, appointments, slot);
  const detailApplications = detail ? applications.filter((a) => a.user_id === detail) : [];

  const applicantRow = (applicant: Applicant, rank?: number) => {
    const { best: app, requests } = applicant;
    const placed = appointments.filter((a) => a.user_id === app.user_id);
    const screenshot = requests.find((r) => r.verification_image_url)?.verification_image_url;
    // The same Player ID from a second browser: possibly a new device, possibly an impostor.
    const duplicated = applications.some(
      (a) => a.user_id !== app.user_id && a.profiles.player_id && a.profiles.player_id === app.profiles.player_id,
    );
    return (
      <li key={app.user_id} className="rounded-lg border border-slate-800 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {rank !== undefined && <span className="font-mono text-xs text-slate-500">#{rank}</span>}
          <button
            type="button"
            title="Show details"
            className="cursor-pointer text-left font-semibold break-all underline decoration-slate-500 decoration-dotted underline-offset-4 hover:text-emerald-300"
            onClick={() => setDetail(app.user_id)}
          >
            {app.profiles.in_game_name}
          </button>
          <span className="text-xs text-slate-400">
            {[tagText(app.profiles.alliance_tag), tcText(app.profiles), app.profiles.player_id && `ID ${app.profiles.player_id}`]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {app.user_id === suggestion?.best.user_id && <Badge tone="green">★ Best open pick</Badge>}
          {app.troop_level ? <Badge tone="green">{troopLabel(app)}</Badge> : null}
          <span className="ml-auto font-semibold text-emerald-300 tabular-nums">
            {formatPoints(rankScore(app))}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">{summarizeItems(app, 6)}</p>
        {(app.speedups_mins > 0 || (app.general_speedups_mins ?? 0) > 0) && (
          <p className="text-xs text-slate-500">Speedups: {speedupSummary(app, dayTypes(day, Boolean(app.research_speedups_mins)))}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {requests.map((r) => (
            <Badge key={r.id}>
              Asked {SHORT[r.requested_title]} {r.time_slot}
            </Badge>
          ))}
          {placed.map((p) => (
            <Badge key={p.id} tone="green">
              Has {SHORT[p.assigned_title]} {p.time_slot}
            </Badge>
          ))}
          {!app.profiles.verified && <Badge tone="red">ID not checked</Badge>}
          {duplicated && <Badge tone="red">Same ID from another device</Badge>}
          {screenshot ? (
            <button type="button" className="cursor-pointer text-xs text-sky-300 underline" onClick={() => openScreenshot(screenshot)}>
              Screenshot
            </button>
          ) : (
            <Badge tone="amber">Unverified</Badge>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {titles.map((t) => {
            const current = holder.get(`${slot}|${t}`);
            const isHolder = current?.user_id === app.user_id;
            // One title per player per window.
            const busy = placed.some((a) => a.time_slot === slot);
            return (
              <Button key={t} size="sm" disabled={pending || isHolder || current?.is_locked || busy} onClick={() => assign(requestForTitle(applicant, t), t)}>
                {isHolder ? `✓ ${t}` : `${current ? "Replace" : "Assign"} ${t}`}
              </Button>
            );
          })}
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => setApplicationStatus(requests.map((r) => r.id), "rejected", day))}>
            Reject
          </Button>
        </div>
      </li>
    );
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {detail && detailApplications.length > 0 && (
        <PlayerPane
          key={detail}
          day={day}
          applications={detailApplications}
          appointments={appointments.filter((a) => a.user_id === detail)}
          onClose={() => setDetail(null)}
        />
      )}
      {/* Capped on small screens too, so the assignment panel stays within reach. */}
      <Card className="max-h-[45vh] overflow-y-auto p-2 sm:p-2 lg:max-h-[75vh]">
        <ul className="space-y-1">
          {TIME_SLOTS.map((s) => {
            const applicants = applicantsForSlot(applications, s);
            const waiting = applicants.filter((a) => a.requests.some((r) => r.status === "pending")).length;
            return (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={s === slot}
                  onClick={() => selectSlot(s)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left",
                    s === slot ? "border-sky-500 bg-sky-950/40" : "border-transparent hover:bg-slate-800/60",
                  )}
                >
                  <span className="w-12 font-mono text-sm">{s}</span>
                  <span className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1">
                    {titles.map((t) => {
                      const appt = holder.get(`${s}|${t}`);
                      const app = appt && appById.get(appt.application_id);
                      return (
                        <span
                          key={t}
                          className={cn(
                            "truncate rounded-md border px-2 py-0.5 text-xs",
                            appt ? "border-emerald-700 bg-emerald-950/50 text-emerald-200" : "border-dashed border-slate-700 text-slate-500",
                          )}
                        >
                          {SHORT[t]}: {appt ? `${appt.is_locked ? "🔒 " : ""}${app?.profiles.in_game_name ?? "Assigned"}` : "open"}
                        </span>
                      );
                    })}
                  </span>
                  <span className="flex w-20 items-center justify-end gap-1.5 text-xs text-slate-400">
                    {waiting > 0 && <span className="dot-amber" aria-hidden />}
                    {applicants.length > 0 &&
                      `${applicants.length} · ${applicants[0].best.troop_level ? `Lv ${applicants[0].best.troop_level} · ` : ""}${formatCompactPoints(rankScore(applicants[0].best))}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <div ref={panel} className="scroll-mt-20 space-y-4">
        <Card>
          <CardTitle>{slot} UTC — assignments</CardTitle>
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
                <li key={t} className={cn("flex flex-wrap items-center gap-2 rounded-lg border p-3", appt ? "glow-green border-transparent" : "border-dashed border-slate-700")}>
                  <span className="text-xs text-slate-400">{t}</span>
                  <span className="font-semibold break-all">{app?.profiles.in_game_name ?? (appt ? "Assigned" : "Open")}</span>
                  {appt && <Badge tone={appt.source === "auto" ? "neutral" : "amber"}>{appt.source === "auto" ? "Automatic" : "Set by staff"}</Badge>}
                  {appt && !applications.some((a) => a.user_id === appt.user_id && a.time_slot === appt.time_slot) && (
                    <Badge tone="amber">Not a time they chose</Badge>
                  )}
                  {appt && (
                    <span className="ml-auto flex flex-wrap gap-2">
                      {app && (
                        <CopyButton
                          label="Copy ping"
                          text={pingLine({ ...app.profiles, assigned_title: t, time_slot: slot })}
                        />
                      )}
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setAppointmentLock(appt.id, !appt.is_locked, day))}>
                        {appt.is_locked ? "Unlock" : "Lock"}
                      </Button>
                      <Button size="sm" variant="destructive" disabled={pending || appt.is_locked} onClick={() => run(() => removeAppointment(appt.id, day))}>
                        Remove
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardTitle>Applicants for {slot} ({ranked.length})</CardTitle>
          {ranked.length === 0 && <p className="text-sm text-slate-500">Nobody requested this window.</p>}
          <ul className="space-y-2">{ranked.map((a, i) => applicantRow(a, i + 1))}</ul>
        </Card>

        {nearby.length > 0 && (
          <details className="rounded-xl border border-slate-800 bg-slate-900/70 p-4" open={ranked.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold">
              Adjacent windows (±30 min) — override candidates ({nearby.length})
            </summary>
            <ul className="mt-3 space-y-2">{nearby.map((a) => applicantRow(a))}</ul>
          </details>
        )}

        {rejected.length > 0 && (
          <details className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <summary className="cursor-pointer text-sm font-semibold">Rejected ({rejected.length})</summary>
            <ul className="mt-3 space-y-2">
              {rejected.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <span className="break-all">
                    {a.profiles.in_game_name} · {SHORT[a.requested_title]} · {a.troop_level ? `Lv ${a.troop_level} · ` : ""}
                    {formatPoints(rankScore(a))}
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
