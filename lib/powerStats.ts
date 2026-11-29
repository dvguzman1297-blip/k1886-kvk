/** `powers` is sorted highest first. */
export function summarize(powers: number[]) {
  const average = (list: number[]) => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : 0);
  const n = powers.length;
  return {
    average: average(powers),
    median: n ? (powers[Math.floor((n - 1) / 2)] + powers[Math.ceil((n - 1) / 2)]) / 2 : 0,
    top100: average(powers.slice(0, 100)),
    total: powers.reduce((sum, v) => sum + v, 0),
  };
}

export const compact = (power: number) =>
  power >= 1_000_000_000 ? `${(power / 1_000_000_000).toFixed(2)}B` : `${(power / 1_000_000).toFixed(1)}M`;

/** No tags means every alliance. `search` matches part of a name, ignoring case. */
export function filterPlayers<T extends { name: string; tag: string }>(players: T[], tags: ReadonlySet<string>, search = "") {
  const text = search.trim().toLocaleLowerCase();
  return players.filter((p) => (!tags.size || tags.has(p.tag)) && p.name.toLocaleLowerCase().includes(text));
}

/** Alliances in the list with their player counts, largest first. An empty tag means none is listed. */
export function allianceCounts(players: { tag: string }[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const { tag } of players) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
