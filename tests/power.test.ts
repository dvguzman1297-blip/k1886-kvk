import { describe, expect, it } from "vitest";
import { COOLDOWN_MS, pullState } from "@/lib/powerPull";
import { allianceCounts, filterPlayers, summarize } from "@/lib/powerStats";
import { buildSnapshot } from "../scripts/power-stats.mjs";

const board = (rows: object[]) => ({ boards: [{ rows }] });

describe("kingdom power", () => {
  it("merges rosters with leaderboard players", async () => {
    const snapshot = await buildSnapshot(async (path: string) => {
      if (path.includes("alliance_power")) return board([{ abbr: "AAA" }]);
      if (path.includes("personal_power")) return board([{ uid: 1, nick_name: "a", score: 50 }, { uid: 3, nick_name: "c", score: 30 }]);
      return { roster: { members: [{ uid: 1, nick_name: "a", power: 50 }, { uid: 2, nick_name: "b", power: 10 }] } };
    });
    expect(snapshot.players).toEqual([
      { id: "1", name: "a", tag: "AAA", power: 50, kills: null, tc: null },
      { id: "3", name: "c", tag: "", power: 30, kills: null, tc: null },
      { id: "2", name: "b", tag: "AAA", power: 10, kills: null, tc: null },
    ]);
  });

  it("averages and takes the middle value", () => {
    expect(summarize([40, 30, 20, 10])).toMatchObject({ average: 25, median: 25, total: 100 });
  });

  it("filters by several alliances and by name", () => {
    const players = [{ name: "Ann", tag: "A" }, { name: "Bob", tag: "B" }, { name: "Anya", tag: "C" }];
    expect(filterPlayers(players, new Set()).length).toBe(3);
    expect(filterPlayers(players, new Set(["A", "B"])).map((p) => p.name)).toEqual(["Ann", "Bob"]);
    expect(filterPlayers(players, new Set(["C"]), " an ").map((p) => p.name)).toEqual(["Anya"]);
  });

  it("spaces refreshes out", () => {
    const at = "2026-01-01T11:59:00Z";
    const now = Date.parse("2026-01-01T12:00:00Z");
    const running = { status: "running", started_at: at, finished_at: null } as const;
    const done = { status: "done", started_at: at, finished_at: at } as const;
    expect(pullState(null, now)).toMatchObject({ running: false, nextAt: null });
    expect(pullState(running, now).running).toBe(true);
    expect(pullState(running, now + COOLDOWN_MS).running).toBe(false);
    expect(pullState(done, now).nextAt).toBe(Date.parse(at) + COOLDOWN_MS);
    expect(pullState(done, now + COOLDOWN_MS).nextAt).toBeNull();
  });

  it("counts players per alliance, keeping tag case apart", () => {
    expect(allianceCounts([{ tag: "KTa" }, { tag: "KTA" }, { tag: "KTA" }])).toEqual([["KTA", 2], ["KTa", 1]]);
  });
});
