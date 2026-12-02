"use client";

import { useState } from "react";
import { deleteApplication } from "./actions";
import { PlayerPane } from "./player-pane";
import { SHORT, playerFlags, useStaffActions } from "./shared";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { formatPoints } from "@/lib/calculator";
import { troopLabel } from "@/lib/dayResources";
import { rankApplicants, rankScore } from "@/lib/matching";
import { tagText, tcText } from "@/lib/player";
import type { Day } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTERS = ["All", "Waiting", "To check"] as const;
type Filter = (typeof FILTERS)[number];

/** Everyone who applied for the day, once each, highest rank first. */
export function Roster({
  day,
  applications,
  appointments,
  onShowSlot,
}: {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  onShowSlot: (slot: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const { error, pending, run, openScreenshot } = useStaffActions();

  const seen = new Set<string>();
  const players = rankApplicants(applications)
    .filter((a) => !seen.has(a.user_id) && Boolean(seen.add(a.user_id)))
    .map((app, index) => {
      const own = applications.filter((a) => a.user_id === app.user_id);
      const placed = appointments.filter((a) => a.user_id === app.user_id);
      const waiting = placed.length === 0 && own.some((a) => a.status === "pending");
      return {
        app,
        rank: index + 1,
        placed,
        waiting,
        flags: playerFlags(applications, app.user_id),
        screenshot: own.find((a) => a.verification_image_url)?.verification_image_url,
        firstTime: own.map((a) => a.time_slot).sort()[0],
      };
    });

  const needle = query.trim().toLowerCase();
  const matches = (p: (typeof players)[number], f: Filter) => (f === "Waiting" ? p.waiting : f === "To check" ? p.flags.length > 0 : true);
  const shown = players.filter(
    (p) =>
      matches(p, filter) &&
      `${p.app.profiles.alliance_tag} ${p.app.profiles.in_game_name} ${p.app.profiles.player_id ?? ""}`.toLowerCase().includes(needle),
  );
  const open = detail ? applications.filter((a) => a.user_id === detail) : [];

  return (
    <Card>
      {open.length > 0 && (
        <PlayerPane key={detail} day={day} applications={open} appointments={appointments.filter((a) => a.user_id === detail)} onClose={() => setDetail(null)} />
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter players" className="flex rounded-lg border border-slate-700 p-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
              className={cn("cursor-pointer rounded-md px-3 py-1 text-sm", f === filter ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:text-slate-200")}
            >
              {f} {players.filter((p) => matches(p, f)).length}
            </button>
          ))}
        </div>
        <Input type="search" aria-label="Find a player" placeholder="Name, alliance or ID" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-40 flex-1 sm:max-w-64" />
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
      <ul className="divide-y divide-slate-800">
        {shown.map(({ app, rank, placed, waiting, flags, screenshot, firstTime }) => (
          <li key={app.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <span className="w-6 font-mono text-xs text-slate-500">{rank}</span>
            <div className="min-w-0 flex-1 basis-48">
              <button type="button" title="Show details" className="cursor-pointer text-left font-semibold break-all hover:text-emerald-300" onClick={() => setDetail(app.user_id)}>
                {app.profiles.in_game_name}
              </button>
              <span className="ml-2 text-xs text-slate-500">
                {[tagText(app.profiles.alliance_tag).trim(), tcText(app.profiles), troopLabel(app)].filter(Boolean).join(" · ")}
              </span>
            </div>
            <span className="flex flex-wrap gap-1.5 lg:w-56 lg:justify-end">
              {placed.map((p) => (
                <Badge key={p.id} tone="green">
                  {SHORT[p.assigned_title]} {p.time_slot}
                </Badge>
              ))}
              {waiting && <Badge tone="amber">Waiting</Badge>}
              {!waiting && placed.length === 0 && <Badge tone="red">Rejected</Badge>}
              {flags.map((f) => (
                <Badge key={f.label} tone={f.tone}>
                  {f.label}
                </Badge>
              ))}
            </span>
            {/* Fixed width, so scores line up whether or not there is a screenshot. */}
            <span className="flex lg:w-36 lg:justify-end">
              {screenshot && (
                <Button size="sm" variant="ghost" onClick={() => openScreenshot(screenshot)}>
                  Show Screenshot
                </Button>
              )}
            </span>
            <span className="w-24 text-right font-semibold text-emerald-300 tabular-nums">{formatPoints(rankScore(app))}</span>
            <span className="flex w-full flex-wrap justify-end gap-2 lg:w-auto lg:shrink-0 lg:flex-nowrap">
              {app.profiles.player_id && <CopyButton label="Copy ID" text={app.profiles.player_id} />}
              <Button size="sm" variant="outline" onClick={() => onShowSlot(placed[0]?.time_slot ?? firstTime)}>
                Go to time
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  const held = placed.length ? " Their appointment is removed too." : "";
                  if (window.confirm(`Delete ${app.profiles.in_game_name}'s Day ${day} application?${held} This cannot be undone.`)) {
                    run(() => deleteApplication(app.user_id, day));
                  }
                }}
              >
                Delete application
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-4 text-center text-sm text-slate-500">{players.length ? "No player matches." : "Nobody has applied yet."}</p>}
    </Card>
  );
}
