/**
 * What scores on each Kingdom of Power prep day, for the event guide.
 * Figures supplied by kingdom staff (screenshots, 2026-11-28). The values the site ranks
 * applicants by live in lib/calculator.ts (tests check the two agree).
 */
import type { Day } from "@/lib/titles";

/** Points per troop trained, by troop level 1–11 (index 0 = none). */
export const TROOP_POINTS = [0, 3, 4, 5, 8, 12, 18, 25, 35, 45, 60, 75] as const;

export const EVENT_DAYS: Record<Day, { name: string; milestones: [number, number, number]; quickest: string; extraReward?: string }> = {
  1: { name: "City Construction", milestones: [30_000, 100_000, 200_000], quickest: "34 Intel missions" },
  2: { name: "Basic Skills Up", milestones: [40_000, 120_000, 270_000], quickest: "34 Hero Roulette spins", extraReward: "33 Mythic shards" },
  3: { name: "Pet Training", milestones: [80_000, 150_000, 300_000], quickest: "38 Hero Roulette spins", extraReward: "55 Mythic shards" },
  4: { name: "Hero Development", milestones: [80_000, 150_000, 300_000], quickest: "Gathering: 5 marches × 5 rounds" },
  5: { name: "Power Boost", milestones: [40_000, 130_000, 250_000], quickest: "42 Intel missions" },
};

/** An item shown as an icon; the label is its tooltip and screen-reader name. */
export interface Highlight {
  /** File name in public/icons/. */
  icon: string;
  label: string;
}

const SPEEDUPS: Highlight[] = [
  { icon: "construction-speedup", label: "Construction speedups" },
  { icon: "research-speedup", label: "Research speedups" },
  { icon: "training-speedup", label: "Training speedups" },
  { icon: "master-speedup", label: "Master skill speedups" },
];
const GATHERING = { icon: "bread", label: "Gathering" };
const TRUEGOLD = { icon: "truegold", label: "Truegold" };
const TEMPERED = { icon: "tempered-truegold", label: "Tempered Truegold" };
const DUST = { icon: "truegold-dust", label: "Truegold Dust" };
const INTEL = { icon: "intel-mission", label: "Intel missions" };
const ROULETTE = { icon: "hero-roulette", label: "Hero Roulette" };
const SHARDS = { icon: "hero-shard", label: "Hero shards" };
const MITHRIL = { icon: "mithril", label: "Mithril" };
const ADVANCED_MARK = { icon: "advanced-taming-mark", label: "Advanced Taming Mark" };

/**
 * Headline items and the buffs in force each day. "best" is advice derived from the point
 * table and the buffs: spend where the buff applies or the points per item are highest.
 */
export const DAY_SUMMARY: Record<
  Day,
  { emoji: string; highlights: Highlight[]; best: string[]; kingdomBuff: string | null; ministers: string[] }
> = {
  1: {
    emoji: "🛠️",
    highlights: [...SPEEDUPS, TRUEGOLD, TEMPERED, DUST, INTEL],
    best: [
      "Truegold and Tempered Truegold buildings (Town Center, troop buildings)",
      "Finish them with construction speedups while Chief Minister is yours",
      "Keep Truegold Dust and research speedups for Day 2",
    ],
    kingdomBuff: "Ground Works: +10% construction speed",
    ministers: ["Chief Minister: +10% construction speed"],
  },
  2: {
    emoji: "🔬",
    highlights: [...SPEEDUPS, DUST, ROULETTE, SHARDS, GATHERING],
    best: [
      "War Academy research (Truegold Dust)",
      "Long Academy research, finished with research speedups",
      "Hero Roulette spins and hero shards",
    ],
    kingdomBuff: "Fresh Ideas: +10% research speed",
    ministers: ["Chief Minister: +10% research speed"],
  },
  3: {
    emoji: "🐾",
    highlights: [ADVANCED_MARK, { icon: "common-taming-mark", label: "Common Taming Mark" }, { icon: "pet", label: "Pet advancement" }, ROULETTE, SHARDS, INTEL],
    best: ["Pet refinement with Advanced Taming Marks", "Hero Roulette spins and Master Emblems", "Pet advancement"],
    kingdomBuff: null,
    ministers: [],
  },
  4: {
    emoji: "🎖️",
    highlights: [{ icon: "troop", label: "Troop training" }, MITHRIL, { icon: "widget", label: "Exclusive gear widgets" }, { icon: "forgehammer", label: "Forgehammer" }, GATHERING],
    best: [
      "Train your highest troop level, using training speedups while the title is yours",
      "Hero gear with Mithril and Forgehammers",
      "Exclusive gear widgets",
    ],
    kingdomBuff: "Mobilize: +30% training",
    ministers: ["Noble Advisor: +50% troop training speed", "Chief Minister: Noble Advisor overflow"],
  },
  5: {
    emoji: "⚡",
    highlights: [...SPEEDUPS, TRUEGOLD, MITHRIL, ADVANCED_MARK, INTEL],
    best: ["Mithril and exclusive gear widgets", "Tempered Truegold and Truegold buildings", "Advanced Taming Marks and Governor Gear"],
    kingdomBuff: null,
    ministers: [],
  },
};

/** Paid at the milestones every day; all of it can be spent for more points. */
export const DAILY_REWARDS = "3,000 Gems, 10 Truegold, and 30 minutes each of construction, research and training speedups";

export interface Task {
  name: string;
  points: number;
  /** What the points are paid per. */
  per: string;
  days: readonly Day[];
}

const troopTasks: Task[] = TROOP_POINTS.map((points, level) => ({
  name: `Train a T${level} troop`,
  points,
  per: "troop",
  days: [4] as const,
})).slice(1).reverse();

export const TASK_GROUPS: { title: string; tasks: Task[] }[] = [
  {
    title: "Speedups",
    tasks: ["Construction", "Research", "Training", "Master skill"].map((kind) => ({
      name: `${kind} speedups`,
      points: 30,
      per: "minute",
      days: [1, 2, 5] as const,
    })),
  },
  {
    title: "Buildings and research",
    tasks: [
      { name: "Tempered Truegold on buildings", points: 30_000, per: "each", days: [1, 2, 5] },
      { name: "Truegold on buildings", points: 2_000, per: "each", days: [1, 2, 5] },
      { name: "Truegold Dust on research", points: 1_000, per: "each", days: [1, 2, 5] },
    ],
  },
  {
    title: "Governor",
    tasks: [
      { name: "Governor Charm score", points: 70, per: "score", days: [1, 3, 4] },
      { name: "Governor Gear score", points: 36, per: "score", days: [5] },
    ],
  },
  {
    title: "Heroes and Masters",
    tasks: [
      { name: "Hero Roulette", points: 8_000, per: "spin", days: [2, 3] },
      { name: "Exclusive gear widget", points: 8_000, per: "each", days: [4, 5] },
      { name: "Master Emblem", points: 6_000, per: "each", days: [2, 3] },
      { name: "Forgehammer", points: 4_000, per: "each", days: [4, 5] },
      { name: "Mythic hero shard", points: 3_040, per: "each", days: [2, 3] },
      { name: "Epic hero shard", points: 1_220, per: "each", days: [2, 3] },
      { name: "Rare hero shard", points: 350, per: "each", days: [2, 3] },
      { name: "Master's Manuscript", points: 60, per: "each", days: [2, 3] },
    ],
  },
  {
    title: "Pets",
    tasks: [
      { name: "Advanced Taming Mark", points: 15_000, per: "each", days: [3, 5] },
      { name: "Common Taming Mark", points: 1_150, per: "each", days: [3, 5] },
      { name: "Pet advancement", points: 50, per: "score", days: [3, 5] },
    ],
  },
  {
    title: "Troops and more",
    tasks: [
      { name: "Mithril", points: 40_000, per: "each", days: [4, 5] },
      { name: "Intel mission", points: 6_000, per: "mission", days: [1, 3, 5] },
      ...troopTasks,
      { name: "Gather Bread", points: 2, per: "1,000", days: [2, 4, 5] },
      { name: "Gather Wood", points: 2, per: "1,000", days: [2, 4, 5] },
      { name: "Gather Stone", points: 2, per: "200", days: [2, 4, 5] },
      { name: "Gather Iron", points: 2, per: "50", days: [2, 4, 5] },
    ],
  },
];

/** A day's tasks, highest value first. */
export function tasksForDay(day: Day): Task[] {
  return TASK_GROUPS.flatMap((g) => g.tasks)
    .filter((t) => t.days.includes(day))
    .sort((a, b) => b.points - a.points);
}
