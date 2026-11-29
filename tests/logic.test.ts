import { describe, expect, it } from "vitest";
import { calculatePrepPoints, durationToMinutes, sanitizeCount, summarizeItems, MAX_QUANTITY, type ResourceKey } from "@/lib/calculator";
import { planAssignments } from "@/lib/autoAssign";
import { discordMessages, pingLine } from "@/lib/discord";
import { changeMessages, diffSchedules } from "@/lib/scheduleChanges";
import { countSpeedups, dayPoints, daysToMinutes, generalShare, resourcesForDay } from "@/lib/dayResources";
import { applyRange, slotRanges, toLocalTime, zoneName } from "@/lib/timeRange";
import { applicantsForSlot, rankApplicants, requestForTitle, scheduleMetrics } from "@/lib/matching";
import { TIME_SLOTS, adjacentSlots } from "@/lib/slots";
import { titlesForDay } from "@/lib/titles";
import { safeNextPath } from "@/lib/utils";
import type { ApplicationWithProfile, ScheduleEntry } from "@/lib/types";

describe("calculator", () => {
  it("applies every multiplier from the spec", () => {
    const expected: Record<string, number> = {
      speedups_mins: 30,
      truegold_count: 2000,
      truegold_dust_count: 1000,
      tempered_truegold_count: 30000,
      mithril_count: 40000,
      forgehammers_count: 4000,
      widgets_count: 8000,
      common_taming_marks: 1150,
      advanced_taming_marks: 15000,
      rare_hero_shards: 350,
      epic_hero_shards: 1220,
      mythic_hero_shards: 3040,
      roulette_spins: 8000,
      master_emblems_count: 6000,
      master_manuscripts_count: 60,
      charm_guides_count: 0,
      charm_designs_count: 0,
      satin_count: 0,
      gilded_threads_count: 0,
      artisans_visions_count: 0,
    };
    for (const [key, points] of Object.entries(expected)) {
      expect(calculatePrepPoints({ [key]: 1 }), key).toBe(points);
    }
  });

  it("converts speedups and rejects bad input", () => {
    expect(durationToMinutes(1, 2, 3)).toBe(1563);
    expect(durationToMinutes("", "abc", -5)).toBe(0);
    expect(sanitizeCount("1,250")).toBe(1250);
    expect(sanitizeCount(2.9)).toBe(2);
    expect(sanitizeCount(Infinity)).toBe(0);
    expect(sanitizeCount(1e15)).toBe(MAX_QUANTITY);
    expect(summarizeItems({})).toBe("No items declared");
  });
});

describe("titles and slots", () => {
  it("routes titles by day", () => {
    expect(titlesForDay(1)).toEqual(["Chief Minister"]);
    expect(titlesForDay(2)).toEqual(["Chief Minister"]);
    expect(titlesForDay(3)).toEqual(["Turn"]);
    expect(titlesForDay(4)).toEqual(["Chief Minister", "Noble Advisor"]);
    expect(titlesForDay(5)).toEqual(["Turn"]);
  });

  it("has 48 half-hour slots", () => {
    expect(TIME_SLOTS).toHaveLength(48);
    expect(TIME_SLOTS[0]).toBe("00:00");
    expect(TIME_SLOTS[47]).toBe("23:30");
    expect(adjacentSlots("00:00")).toEqual(["00:30"]);
    expect(adjacentSlots("12:00")).toEqual(["11:30", "12:30"]);
  });
});

describe("day forms and availability", () => {
  it("keeps only what scores on the day", () => {
    const all = { speedups_mins: 10, truegold_count: 1, tempered_truegold_count: 1, truegold_dust_count: 1, mithril_count: 1 };
    expect(calculatePrepPoints(resourcesForDay(1, all))).toBe(300 + 2000); // Tempered Truegold is hidden
    expect(calculatePrepPoints(resourcesForDay(2, all))).toBe(300 + 1000);
    expect(calculatePrepPoints(resourcesForDay(4, all))).toBe(300 + 40000);
    expect(calculatePrepPoints(resourcesForDay(3, all))).toBe(0);
    const added = { common_taming_marks: 1, advanced_taming_marks: 1, master_emblems_count: 1, master_manuscripts_count: 1 };
    expect(calculatePrepPoints(resourcesForDay(1, added))).toBe(0);
    expect(calculatePrepPoints(resourcesForDay(2, added))).toBe(6000 + 60);
    expect(calculatePrepPoints(resourcesForDay(3, added))).toBe(1150 + 15000 + 6000 + 60);
    expect(calculatePrepPoints(resourcesForDay(4, added))).toBe(0);
    expect(calculatePrepPoints(resourcesForDay(5, added))).toBe(1150 + 15000);
    // Days as in the kingdom's prep guide.
    const askedDays = (key: ResourceKey) => [1, 2, 3, 4, 5].filter((day) => resourcesForDay(day, { [key]: 1 })[key] > 0);
    for (const key of ["rare_hero_shards", "epic_hero_shards", "mythic_hero_shards"] as const) {
      expect(askedDays(key), key).toEqual([2, 3]);
    }
    expect(askedDays("mithril_count")).toEqual([4, 5]);
    expect(askedDays("forgehammers_count")).toEqual([4, 5]);
    for (const key of ["charm_guides_count", "charm_designs_count"] as const) expect(askedDays(key), key).toEqual([1, 3, 4]);
    for (const key of ["satin_count", "gilded_threads_count", "artisans_visions_count"] as const) {
      expect(askedDays(key), key).toEqual([5]);
    }
  });

  it("splits general speedups between the ticked uses", () => {
    const all = ["construction", "research", "training"];
    for (const day of [1, 2, 4]) expect(generalShare(day, 3000, all)).toBe(1000);
    expect(generalShare(1, 3000, all, true)).toBe(2000); // construction and research both on Day 1
    expect(generalShare(5, 3000, all)).toBe(3000);
    expect(generalShare(2, 3000, ["research"])).toBe(3000);
    expect(generalShare(1, 3000, ["research"])).toBe(0);
    expect(generalShare(1, 101, ["construction", "training"])).toBe(50);
    expect(generalShare(1, 3000, ["construction", "construction", "bogus"])).toBe(3000);
    expect(generalShare(1, 3000, [])).toBe(0);
    expect(generalShare(3, 3000, all)).toBe(0);
  });

  it("puts all general speedups into training on Day 4, whatever was ticked", () => {
    for (const uses of [undefined, [], ["research", "construction"]]) {
      expect(countSpeedups(4, { own: { training: 100 }, generalMins: 3000, uses })).toMatchObject({
        speedups_mins: 3100,
        general_speedups_uses: ["training"],
      });
    }
  });

  it("counts research speedups on Day 1 only when the player opts in", () => {
    const input = { own: { construction: 100, research: 500, training: 7 }, generalMins: 3000, uses: ["research"] };
    expect(countSpeedups(1, input)).toMatchObject({ speedups_mins: 100, day_speedups_mins: 100, research_speedups_mins: 0 });
    expect(countSpeedups(1, { ...input, researchOnDayOne: true })).toMatchObject({
      speedups_mins: 3600,
      day_speedups_mins: 600,
      research_speedups_mins: 3500,
    });
    expect(countSpeedups(2, { ...input, researchOnDayOne: true })).toMatchObject({ speedups_mins: 3500, research_speedups_mins: 0 });
    expect(countSpeedups(3, input)).toEqual({
      speedups_mins: 0,
      day_speedups_mins: 0,
      general_speedups_mins: 0,
      general_speedups_uses: [],
      research_speedups_mins: 0,
    });
  });

  it("ranks Day 4 by speedups times troop level, ignoring other items", () => {
    const all = { speedups_mins: 10, mithril_count: 5, forgehammers_count: 5 };
    expect(dayPoints(4, all)).toBe(300);
    expect(dayPoints(5, all)).toBe(300 + 200_000 + 20_000);

    const app = (id: string, troop_level: number, calculated_prep_points: number) => ({
      id,
      player: id,
      time_slot: "02:00",
      requested_title: "Noble Advisor",
      troop_level,
      calculated_prep_points,
      created_at: "2026-01-01",
    });
    // 20 days at Lv 10, 30 days at Lv 8, 20 days at Lv 8, and a token entry at Lv 11.
    const apps = [app("lv10", 10, 20), app("lv8-more", 8, 30), app("lv8", 8, 20), app("lv11-token", 11, 1)];
    expect(rankApplicants(apps).map((a) => a.id)).toEqual(["lv8-more", "lv10", "lv8", "lv11-token"]);
    // Two titles in the window, so the two highest scores get it.
    const plan = planAssignments(4, apps, []).filter((a) => a.time_slot === "02:00");
    expect(plan.map((a) => a.application_id).sort()).toEqual(["lv10", "lv8-more"]);
  });

  it("reads speedups typed in days", () => {
    expect(daysToMinutes("2.5")).toBe(3600);
    expect(daysToMinutes("2,5")).toBe(3600);
    expect(daysToMinutes("-1")).toBe(0);
    expect(daysToMinutes("")).toBe(0);
  });

  it("selects or erases a whole stretch when dragging", () => {
    const picked = applyRange(new Set(), "02:00", "01:00");
    expect([...picked].sort()).toEqual(["01:00", "01:30", "02:00"]);
    expect([...applyRange(picked, "01:30", "02:00")]).toEqual(["01:00"]);
  });

  it("merges slots into requested stretches", () => {
    expect(slotRanges(["00:30", "00:00", "16:00", "00:30"])).toEqual(["00:00–01:00", "16:00–16:30"]);
    expect(slotRanges(["23:00", "23:30"])).toEqual(["23:00–00:00"]);
    expect(slotRanges([])).toEqual([]);
  });

  it("converts slots to local time", () => {
    expect(toLocalTime("20:00", 480)).toBe("04:00");
    expect(toLocalTime("00:30", -300)).toBe("19:30");
    expect(zoneName(480)).toBe("UTC+8");
    expect(zoneName(-210)).toBe("UTC-3:30");
  });
});

describe("automatic assignment", () => {
  let n = 0;
  const ask = (player: string, points: number, slots: string[], title = "Chief Minister") =>
    slots.map((time_slot) => ({
      id: `${player}-${time_slot}-${title}`,
      player,
      time_slot,
      requested_title: title,
      calculated_prep_points: points,
      created_at: String(++n).padStart(4, "0"),
    }));
  const who = (plan: { application_id: string; time_slot: string; assigned_title: string }[]) =>
    plan.map((p) => `${p.application_id.split("-")[0]}@${p.time_slot} ${p.assigned_title.split(" ")[0]}`);

  it("gives a contested window to the higher points", () => {
    expect(who(planAssignments(1, [...ask("small", 1, ["02:00"]), ...ask("whale", 9, ["02:00"])], []))).toEqual(["whale@02:00 Chief", "small@02:30 Chief"]);
  });

  it("moves a flexible whale so another player also fits, one slot each", () => {
    const plan = planAssignments(1, [...ask("whale", 9, ["02:00", "02:30"]), ...ask("small", 1, ["02:00"])], []);
    expect(who(plan)).toEqual(["small@02:00 Chief", "whale@02:30 Chief"]);
  });

  it("pushes players who lose their time to the following slots, best score first", () => {
    const plan = planAssignments(1, [...ask("a", 3, ["02:00"]), ...ask("b", 2, ["02:00"]), ...ask("c", 1, ["02:00"])], []);
    expect(who(plan)).toEqual(["a@02:00 Chief", "b@02:30 Chief", "c@03:00 Chief"]);
  });

  it("shifts a packed run along when a higher scorer is pushed into it", () => {
    const plan = planAssignments(
      1,
      [...ask("top", 9, ["02:00"]), ...ask("big", 8, ["02:00"]), ...ask("mid", 5, ["02:30"]), ...ask("low", 3, ["03:00"])],
      [],
    );
    expect(who(plan)).toEqual(["top@02:00 Chief", "big@02:30 Chief", "mid@03:00 Chief", "low@03:30 Chief"]);
  });

  it("sends a pushed player to their own free time before shifting them", () => {
    const plan = planAssignments(1, [...ask("top", 9, ["02:00"]), ...ask("big", 8, ["02:00"]), ...ask("mid", 5, ["02:30", "10:00"])], []);
    expect(who(plan)).toEqual(["top@02:00 Chief", "big@02:30 Chief", "mid@10:00 Chief"]);
  });

  it("does not push past a higher scorer or the end of the day", () => {
    const plan = planAssignments(1, [...ask("a", 3, ["23:30"]), ...ask("b", 2, ["23:30"])], []);
    expect(who(plan)).toEqual(["a@23:30 Chief"]);
    const over = planAssignments(1, [...ask("high", 9, ["02:30"]), ...ask("x", 8, ["02:00"]), ...ask("y", 1, ["02:00"])], []);
    expect(who(over)).toEqual(["x@02:00 Chief", "high@02:30 Chief", "y@03:00 Chief"]);
  });

  it("leaves fixed appointments and their players alone", () => {
    const fixed = [{ player: "chosen", time_slot: "02:00", assigned_title: "Chief Minister" }];
    const plan = planAssignments(1, [...ask("chosen", 9, ["03:00"]), ...ask("other", 5, ["02:00", "04:00"])], fixed);
    expect(who(plan)).toEqual(["other@04:00 Chief"]);
    // Replaced by staff at 02:00 with no other choice: the next slot, skipping fixed ones.
    expect(who(planAssignments(1, ask("replaced", 5, ["02:00"]), [...fixed, { player: "p", time_slot: "02:30", assigned_title: "Chief Minister" }]))).toEqual([
      "replaced@03:00 Chief",
    ]);
  });

  it("never gives out a slot that has started", () => {
    // 6 slots (00:00 to 02:30) have started.
    const plan = planAssignments(1, [...ask("early", 9, ["01:00"]), ...ask("split", 5, ["02:00", "05:00"])], [], 6);
    expect(who(plan)).toEqual(["early@03:00 Chief", "split@05:00 Chief"]);
  });

  it("fills both Day 4 titles and respects the requested one first", () => {
    const plan = planAssignments(4, [...ask("a", 3, ["02:00"], "Noble Advisor"), ...ask("b", 2, ["02:00"]), ...ask("c", 1, ["02:00"])], []);
    expect(who(plan)).toEqual(["b@02:00 Chief", "a@02:00 Noble", "c@02:30 Chief"]);
    expect(who(planAssignments(4, [...ask("a", 3, ["02:00"]), ...ask("b", 2, ["02:00"])], []))).toEqual(["a@02:00 Chief", "b@02:00 Noble"]);
  });

  it("does nothing on days without titles", () => {
    expect(planAssignments(6, ask("a", 1, ["02:00"]), [])).toEqual([]);
  });
});

describe("matching and metrics", () => {
  it("ranks whales first, earliest on ties", () => {
    const ranked = rankApplicants([
      { id: "low", calculated_prep_points: 1, created_at: "2026-01-01" },
      { id: "late", calculated_prep_points: 9, created_at: "2026-01-03" },
      { id: "early", calculated_prep_points: 9, created_at: "2026-01-02" },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["early", "late", "low"]);
  });

  it("lists a player once per window, even with both titles requested", () => {
    const app = (id: string, user_id: string, requested_title: string, points: number) =>
      ({ id, user_id, requested_title, calculated_prep_points: points, time_slot: "02:00", status: "pending", created_at: id }) as ApplicationWithProfile;
    const list = applicantsForSlot(
      [app("1", "bob", "Chief Minister", 5), app("2", "bob", "Noble Advisor", 7), app("3", "al", "Chief Minister", 6)],
      "02:00",
    );
    expect(list.map((a) => a.best.id)).toEqual(["2", "3"]);
    expect(requestForTitle(list[0], "Chief Minister").id).toBe("1");
    expect(requestForTitle(list[1], "Noble Advisor").id).toBe("3");
  });

  it("counts a player's points once per day", () => {
    const entry = (player_key: number, time_slot: string) =>
      ({ day_number: 4, player_key, time_slot, calculated_prep_points: 100 }) as ScheduleEntry;
    expect(scheduleMetrics(4, [entry(1, "00:00"), entry(1, "00:30"), entry(2, "00:00")])).toEqual({
      assignedPlayers: 2,
      openSlots: 93,
      projectedPoints: 200,
    });
    expect(scheduleMetrics(3, []).openSlots).toBe(48);
  });
});

describe("discord and redirects", () => {
  const line = { in_game_name: "Aria", alliance_tag: "WFP", assigned_title: "Chief Minister", time_slot: "02:30" };

  it("formats a ping", () => {
    expect(pingLine(line)).toBe("@Aria [WFP] - You are assigned as **Chief Minister** at **02:30 UTC**");
  });

  it("neutralises mass mentions in player names", () => {
    for (const name of ["everyone", "here", "@everyone", "<@&123456>"]) {
      const out = pingLine({ ...line, in_game_name: name });
      expect(out).not.toMatch(/@(everyone|here)\b/);
      expect(out).not.toContain("<@");
    }
  });

  it("splits long announcements under Discord's limit", () => {
    const messages = discordMessages(4, Array.from({ length: 96 }, () => line));
    expect(messages.length).toBeGreaterThan(1);
    expect(messages.every((m) => m.length <= 2000)).toBe(true);
  });

  it("blocks open redirects", () => {
    expect(safeNextPath("/admin")).toBe("/admin");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", undefined]) {
      expect(safeNextPath(bad)).toBe("/apply");
    }
  });
});

describe("schedule change announcements", () => {
  const seat = (player: string, time_slot: string, assigned_title = "Chief Minister") => ({
    player,
    in_game_name: player,
    alliance_tag: "",
    time_slot,
    assigned_title,
  });

  it("is silent when nothing changed", () => {
    const same = [seat("a", "01:00"), seat("b", "02:00")];
    expect(diffSchedules(same, [...same].reverse())).toEqual([]);
    expect(changeMessages(1, [])).toEqual([]);
  });

  it("reports new, moved and lost slots once each", () => {
    const changes = diffSchedules(
      [seat("stays", "00:00"), seat("moves", "01:00"), seat("drops", "03:00")],
      [seat("stays", "00:00"), seat("moves", "02:00"), seat("fresh", "01:00")],
    );
    expect(changeMessages(1, changes)).toEqual([
      "## 👑 KvK Prep Day 1 — Construction · schedule update\n" +
        "@fresh - You are assigned as **Chief Minister** at **01:00 UTC**\n" +
        "@moves - Moved to **Chief Minister** at **02:00 UTC** (was 01:00 UTC)\n" +
        "@drops - You no longer hold **Chief Minister** at **03:00 UTC**",
    ]);
  });

  it("names the old title when it changes", () => {
    const changes = diffSchedules([seat("a", "01:00")], [seat("a", "01:00", "Noble Advisor")]);
    expect(changeMessages(4, changes)[0]).toContain("(was Chief Minister 01:00 UTC)");
  });
});
