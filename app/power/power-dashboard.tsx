"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { tagText } from "@/lib/player";
import { allianceCounts, compact, filterPlayers, summarize } from "@/lib/powerStats";
import { cn } from "@/lib/utils";

type Player = { name: string; tag: string; power: number };

const PAGE = 100;
/** Alliance buttons shown before "Show all". */
const FEW = 12;

const label = (tag: string) => (tag ? tagText(tag) : "No alliance listed");

export function PowerDashboard({ players }: { players: Player[] }) {
  // Nothing selected means every alliance.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const ranked = players.map((p, i) => ({ ...p, rank: i + 1 }));
  const alliances = allianceCounts(players);
  const chosen = filterPlayers(ranked, selected);
  const listed = filterPlayers(chosen, new Set(), search);
  const stats = summarize(chosen.map((p) => p.power));
  const share = stats.total / (summarize(players.map((p) => p.power)).total || 1);
  const highest = players[0]?.power || 1;
  const visible = alliances.filter(([tag], i) => showAll || i < FEW || selected.has(tag));

  function select(next: ReadonlySet<string>) {
    setSelected(next);
    setLimit(PAGE);
  }

  function toggle(tag: string) {
    const next = new Set(selected);
    if (!next.delete(tag)) next.add(tag);
    select(next);
  }

  const figures = [
    ["Average", stats.average, "per player"],
    ["Median", stats.median, "the middle player"],
    ["Top 100 average", stats.top100, chosen.length < 100 ? `only ${chosen.length} players` : "strongest 100"],
    ["Total power", stats.total, `${(share * 100).toFixed(share === 1 ? 0 : 1)}% of the top ${players.length}`],
  ] as const;

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="mb-0">Alliances</CardTitle>
          <Button variant="outline" size="sm" disabled={!selected.size} onClick={() => select(new Set())}>
            Clear selection
          </Button>
        </div>
        <div role="group" aria-label="Filter by alliance" className="flex flex-wrap gap-2">
          {visible.map(([tag, count]) => {
            const on = selected.has(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(tag)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors",
                  on
                    ? "border-emerald-500 bg-emerald-950/70 font-medium text-emerald-300"
                    : "border-slate-700 text-slate-300 hover:bg-slate-800",
                )}
              >
                {on && <span aria-hidden="true">✓ </span>}
                {label(tag)} <span className="text-xs text-slate-500 tabular-nums">{count}</span>
              </button>
            );
          })}
          {alliances.length > FEW && (
            <Button variant="ghost" size="sm" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${alliances.length}`}
            </Button>
          )}
        </div>
      </Card>

      <section aria-label="Figures for the selected alliances" className="space-y-2">
        <p role="status" className="text-sm text-slate-400">
          {selected.size
            ? `${chosen.length} players from ${[...selected].map(label).join(", ")}`
            : `All ${chosen.length} players, every alliance`}
        </p>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {figures.map(([name, value, hint]) => (
            <Card key={name}>
              <dt className="text-sm text-slate-400">{name}</dt>
              <dd className="text-2xl font-bold text-emerald-300 tabular-nums">{compact(value)}</dd>
              <dd className="text-xs text-slate-500">{hint}</dd>
            </Card>
          ))}
        </dl>
      </section>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="mb-0">Players</CardTitle>
          <Input
            type="search"
            aria-label="Search by player name"
            placeholder="Search by player name"
            className="sm:w-64"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-slate-400">
            <tr>
              <th className="w-14 py-2 font-medium" title="Kingdom rank">
                Rank
              </th>
              <th className="py-2 pr-3 font-medium">Player</th>
              <th className="w-24 py-2 text-right font-medium sm:w-56">Power</th>
            </tr>
          </thead>
          <tbody>
            {listed.slice(0, limit).map((p) => (
              <tr key={p.rank} className="border-t border-slate-800 hover:bg-slate-800/40">
                <td className={cn("py-2 tabular-nums", p.rank <= 3 ? "font-bold text-amber-300" : "text-slate-500")}>
                  {p.rank}
                </td>
                <td className="py-2 pr-3 break-words">
                  <span className="mr-2 font-medium text-slate-100">{p.name}</span>
                  {p.tag && <Badge>{p.tag}</Badge>}
                </td>
                <td className="py-2 text-right tabular-nums" title={p.power.toLocaleString("en-US")}>
                  {compact(p.power)}
                  {/* Length is relative to the strongest player in the kingdom. */}
                  <div aria-hidden="true" className="mt-1 ml-auto hidden h-1 rounded-full bg-slate-800 sm:block">
                    <div className="h-full rounded-full bg-emerald-500/70" style={{ width: `${(p.power / highest) * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!listed.length && <p className="py-6 text-center text-sm text-slate-500">No player matches that name.</p>}
        {listed.length > limit && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="text-sm text-slate-500">
              Showing {limit} of {listed.length}
            </span>
            <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>
              Show more
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setLimit(listed.length)}>
              Show all
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
