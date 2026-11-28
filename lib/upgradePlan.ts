/**
 * Building upgrade costs, TG1 to TG5, and a planner that spends declared TrueGold and speedups.
 * Cost figures: https://kingshotbattlemaster.com/buildings/ (retrieved 2026-11-28). Times are base times.
 * No Tempered TrueGold is needed in this range. Building prerequisites are not modelled.
 */

/** [bread (= wood), stone, iron, truegold, base hours]; resources in millions. */
type Row = readonly [number, number, number, number, number];
/** One row per band: reaching TG1, then TG1-1…TG2, TG2-1…TG3, TG3-1…TG4, TG4-1…TG5. */
type Bands = readonly [Row, Row, Row, Row, Row];

const TROOP: Bands = [
  [23, 4.7, 1.1, 59, 25],
  [25, 5, 1.2, 71, 32],
  [27, 5.5, 1.3, 107, 39],
  [28, 5.7, 1.4, 126, 43],
  [29, 5.9, 1.4, 150, 50],
];

/** In upgrade order. */
export const BUILDINGS = [
  {
    name: "Town Center",
    bands: [
      [67, 13, 3.3, 132, 168],
      [72, 14, 3.6, 158, 216],
      [79, 15, 3.9, 238, 264],
      [82, 16, 4.1, 280, 288],
      [84, 16, 4.2, 335, 336],
    ] as Bands,
  },
  { name: "Barracks", bands: TROOP },
  { name: "Stable", bands: TROOP },
  { name: "Range", bands: TROOP },
  {
    name: "Embassy",
    bands: [
      [13, 2.7, 0.67, 33, 110],
      [14, 2.9, 0.72, 39, 142],
      [15, 3.1, 0.79, 59, 174],
      [16, 3.2, 0.82, 70, 190],
      [16, 3.3, 0.84, 83, 221],
    ] as Bands,
  },
  {
    name: "War Academy",
    bands: [
      [0, 0, 0, 0, 0],
      [36, 7.2, 1.8, 71, 43],
      [39, 7.9, 1.9, 107, 52],
      [41, 8.2, 2, 126, 57],
      [42, 8.2, 2.1, 150, 67],
    ] as Bands,
  },
] as const;

/** Levels are counted in steps from TG1 (0) to TG5 (20). */
export const MAX_STEP = 20;

export function stepLabel(step: number): string {
  const part = step % 5;
  return `TG ${1 + Math.floor(step / 5)}${part ? `-${part}` : ""}`;
}

/** The lookup's Town Center number (35 = TG1) as a step, or null outside the range we have costs for. */
export function stepFromTcLevel(tcLevel: number): number | null {
  const step = tcLevel - 35;
  return step >= 0 && step <= MAX_STEP ? step : null;
}

export interface Upgrade {
  name: string;
  from: number;
  to: number;
  truegold: number;
  minutes: number;
  bread: number;
  wood: number;
  stone: number;
  iron: number;
}

export interface PlanInput {
  /** Current step of each building, in BUILDINGS order. */
  levels: number[];
  truegold: number;
  speedupMins: number;
  /** Construction speed bonus, in percent. */
  speed: number;
  doubleTime: boolean;
}

/**
 * Takes one step per building in turn until nothing else is affordable. A building is never taken
 * past the Town Center, which is first in the list so it opens the way for the rest.
 */
export function planUpgrades({ levels, truegold, speedupMins, speed, doubleTime }: PlanInput) {
  const timeFactor = (doubleTime ? 0.8 : 1) / (1 + Math.max(0, speed) / 100);
  const plan: Upgrade[] = BUILDINGS.map((b, i) => ({
    name: b.name, from: levels[i], to: levels[i], truegold: 0, minutes: 0, bread: 0, wood: 0, stone: 0, iron: 0,
  }));
  let truegoldLeft = truegold;
  let minutesLeft = speedupMins;

  for (let progressed = true; progressed; ) {
    progressed = false;
    plan.forEach((upgrade, i) => {
      const next = upgrade.to + 1;
      if (next > MAX_STEP || (i > 0 && next > plan[0].to)) return;
      const [food, stone, iron, cost, hours] = BUILDINGS[i].bands[Math.ceil(next / 5)];
      const minutes = hours * 60 * timeFactor;
      if (cost > truegoldLeft || minutes > minutesLeft) return;
      truegoldLeft -= cost;
      minutesLeft -= minutes;
      upgrade.to = next;
      upgrade.truegold += cost;
      upgrade.minutes += minutes;
      upgrade.bread += food * 1e6;
      upgrade.wood += food * 1e6;
      upgrade.stone += stone * 1e6;
      upgrade.iron += iron * 1e6;
      progressed = true;
    });
  }

  return { upgrades: plan.filter((u) => u.to > u.from), truegoldLeft, minutesLeft: Math.floor(minutesLeft) };
}
