"use client";

import { useState } from "react";
import { deleteRequests, setApplicationStatus } from "./actions";
import { PlayerPane } from "./player-pane";
import { useStaffActions } from "./shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { formatPoints } from "@/lib/calculator";
import { rankScore } from "@/lib/matching";
import { tagText } from "@/lib/player";
import { titlesForDay, type Day } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTERS = ["All", "Pending", "Approved", "Rejected"] as const;
type Filter = (typeof FILTERS)[number];
const SORTS = { time: "Time", rank: "Highest score", newest: "Newest first" } as const;
type Sort = keyof typeof SORTS;

/** Every requested time for the day, one row per time and title, for staff to review and clean up. */
export function Requests({
  day,
  applications,
  appointments,
}: {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
}) {
  const [filter, setFilter] = useState<Filter>("All");
  const [title, setTitle] = useState("all");
  const [sort, setSort] = useState<Sort>("time");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<string | null>(null);
  const { error, pending, run } = useStaffActions();

  const titles = titlesForDay(day);
  const appointmentFor = new Map(appointments.map((a) => [a.application_id, a]));
  const statusOf = (a: ApplicationWithProfile): Exclude<Filter, "All"> =>
    a.status === "rejected" ? "Rejected" : appointmentFor.has(a.id) ? "Approved" : "Pending";

  const needle = query.trim().toLowerCase();
  const count = (f: Filter) => applications.filter((a) => f === "All" || statusOf(a) === f).length;
  const shown = applications
    .filter(
      (a) =>
        (filter === "All" || statusOf(a) === filter) &&
        (title === "all" || a.requested_title === title) &&
        `${a.profiles.alliance_tag} ${a.profiles.in_game_name} ${a.profiles.player_id ?? ""}`.toLowerCase().includes(needle),
    )
    .sort((a, b) =>
      sort === "rank"
        ? rankScore(b) - rankScore(a)
        : sort === "newest"
          ? b.created_at.localeCompare(a.created_at)
          : a.time_slot.localeCompare(b.time_slot) || rankScore(b) - rankScore(a),
    );

  // Selections follow the list: a row filtered out or deleted no longer counts.
  const shownIds = new Set(shown.map((a) => a.id));
  const chosen = shown.filter((a) => picked.has(a.id));
  const allPicked = shown.length > 0 && chosen.length === shown.length;
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  function setStatus(rows: ApplicationWithProfile[], status: "pending" | "rejected") {
    const placed = status === "rejected" && rows.some((a) => appointmentFor.has(a.id));
    if (placed && !window.confirm("Rejecting removes the appointments made from these requests. Continue?")) return;
    run(async () => {
      const result = await setApplicationStatus(rows.map((a) => a.id), status, day);
      if (result.ok) setPicked(new Set());
      return result;
    });
  }

  function remove(rows: ApplicationWithProfile[]) {
    const placed = rows.filter((a) => appointmentFor.has(a.id)).length;
    const what = rows.length === 1 ? `${rows[0].profiles.in_game_name}'s ${rows[0].time_slot} request` : `${rows.length} requests`;
    const held = placed ? ` ${placed} appointment${placed === 1 ? " is" : "s are"} removed too.` : "";
    if (!window.confirm(`Delete ${what}?${held} This cannot be undone.`)) return;
    run(async () => {
      const result = await deleteRequests(rows.map((a) => a.id), day);
      if (result.ok) setPicked(new Set());
      return result;
    });
  }

  const open = detail ? applications.filter((a) => a.user_id === detail) : [];

  return (
    <Card>
      {open.length > 0 && (
        <PlayerPane key={detail} day={day} applications={open} appointments={appointments.filter((a) => a.user_id === detail)} onClose={() => setDetail(null)} />
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter requests" className="flex rounded-lg border border-slate-700 p-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={cn("cursor-pointer rounded-md px-3 py-1 text-sm", f === filter ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:text-slate-200")}
            >
              {f} {count(f)}
            </button>
          ))}
        </div>
        {titles.length > 1 && (
          <Select aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-9 w-auto">
            <option value="all">Both titles</option>
            {titles.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        )}
        <Select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 w-auto">
          {Object.entries(SORTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Input type="search" aria-label="Find a request" placeholder="Name, alliance or ID" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-40 flex-1 sm:max-w-64" />
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-slate-300">
          <input
            type="checkbox"
            className="accent-emerald-400"
            checked={allPicked}
            disabled={shown.length === 0}
            onChange={() => setPicked(allPicked ? new Set() : new Set(shownIds))}
          />
          {chosen.length ? `${chosen.length} selected` : `Select all ${shown.length}`}
        </label>
        {chosen.length > 0 && (
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus(chosen, "rejected")}>
              Reject
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus(chosen, "pending")}>
              Restore
            </Button>
            <Button size="sm" variant="destructive" disabled={pending} onClick={() => remove(chosen)}>
              Delete
            </Button>
          </span>
        )}
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}

      {/* Same widths as the row cells below, so the headings sit over their columns. */}
      <div aria-hidden className="hidden items-center gap-x-3 border-b border-slate-700 pb-1.5 text-xs font-medium tracking-wide text-slate-400 uppercase lg:flex">
        <span className="size-4 shrink-0" />
        <span className="w-14 shrink-0">Time</span>
        <span className="flex-1">Player</span>
        <span className="w-36">Title</span>
        <span className="w-48">Status</span>
        <span className="w-24 text-right">Score</span>
        <span className="w-52 text-right">Actions</span>
      </div>
      <ul className="divide-y divide-slate-800">
        {shown.map((a) => {
          const status = statusOf(a);
          const appt = appointmentFor.get(a.id);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <input
                type="checkbox"
                aria-label={`Select ${a.profiles.in_game_name} at ${a.time_slot}`}
                className="size-4 shrink-0 accent-emerald-400"
                checked={picked.has(a.id)}
                onChange={() => toggle(a.id)}
              />
              <span className="w-14 shrink-0 font-mono text-sm text-amber-200">{a.time_slot}</span>
              <div className="min-w-0 flex-1 basis-44">
                <button type="button" title="Show details" className="cursor-pointer text-left font-semibold break-all hover:text-emerald-300" onClick={() => setDetail(a.user_id)}>
                  {a.profiles.in_game_name}
                </button>
                <span className="ml-2 text-xs text-slate-500">{tagText(a.profiles.alliance_tag).trim()}</span>
              </div>
              <span className="lg:w-36">
                <Badge>{a.requested_title}</Badge>
              </span>
              <span className="lg:w-48">
                <Badge tone={status === "Approved" ? "green" : status === "Rejected" ? "red" : "amber"}>
                  {status === "Approved" && appt
                    ? `Assigned${appt.assigned_title !== a.requested_title ? ` ${appt.assigned_title}` : ""}${appt.time_slot !== a.time_slot ? ` ${appt.time_slot}` : ""}`
                    : status}
                  {appt?.is_locked && " 🔒"}
                </Badge>
              </span>
              <span className="w-24 text-right font-semibold text-emerald-300 tabular-nums">{formatPoints(rankScore(a))}</span>
              <span className="flex w-full flex-wrap justify-end gap-2 lg:w-52">
                {status === "Rejected" ? (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus([a], "pending")}>
                    Restore
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus([a], "rejected")}>
                    Reject
                  </Button>
                )}
                <Button size="sm" variant="destructive" disabled={pending} onClick={() => remove([a])}>
                  Delete
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && (
        <p className="py-4 text-center text-sm text-slate-500">{applications.length ? "No request matches." : "Nobody has requested a time yet."}</p>
      )}
    </Card>
  );
}
