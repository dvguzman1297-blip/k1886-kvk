export const KINGDOM_ID = 1886;
export const TOP = 1000;
/** Stop after this many alliances in a row add nobody to the top 1000. */
const QUIET_LIMIT = 5;

/**
 * Returns a fetcher for MightPulse /v1 paths, one request every `pauseMs`.
 * @param {{ key: string, base?: string, pauseMs?: number, timeLimitMs?: number }} options
 */
export function createGet({ key, base = "https://api.mightpulse.com", pauseMs = 1100, timeLimitMs = Infinity }) {
  const stopAt = Date.now() + timeLimitMs;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  return async (/** @type {string} */ path) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await sleep(pauseMs);
      if (Date.now() > stopAt) throw new Error("The pull took too long");
      const response = await fetch(`${base}/v1${path}`, {
        headers: { Authorization: `Bearer ${key}`, "User-Agent": "KvKAppointments/1.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      });
      // 202: still being fetched from the game. 429: too fast.
      if (response.status === 202 || response.status === 429) {
        await sleep((Number(response.headers.get("retry-after")) || 15) * 1000);
        continue;
      }
      if (!response.ok) {
        throw Object.assign(new Error(`MightPulse returned ${response.status} for ${path}`), { status: response.status });
      }
      return response.json();
    }
    throw new Error(`MightPulse did not answer for ${path}`);
  };
}

/**
 * `get` fetches one MightPulse /v1 path. A roster that is not found is skipped and listed; any other failure
 * throws, so a partial list is never saved.
 * Alliances are read strongest first; the top 100 leaderboard then fills in players no roster held.
 * Returns every player read, strongest first. `id` is the game's account id: never store or send it as is.
 * @param {(path: string) => Promise<any>} get
 * @param {(line: string) => void} [log]
 */
export async function buildSnapshot(get, log = () => {}) {
  const alliances = rows(await get(`/kingdoms/${KINGDOM_ID}/ranks?board=alliance_power&limit=100`));
  const leaders = rows(await get(`/kingdoms/${KINGDOM_ID}/ranks?board=personal_power&limit=100`));
  const players = new Map();
  let quiet = 0;
  let alliancesRead = 0;
  const skipped = [];

  for (const { abbr } of alliances) {
    let data;
    try {
      data = await get(`/alliances/${KINGDOM_ID}/${encodeURIComponent(abbr)}?include=info,roster&wait=30`);
    } catch (error) {
      if (error.status !== 404) throw error;
      skipped.push(abbr);
      log(`[${abbr}] not found, skipped`);
      continue;
    }
    const members = rows(data.roster ?? data.alliance?.roster ?? data.members);
    for (const m of members) {
      const power = Number(m.power);
      if (!(power > 0)) continue;
      const id = String(m.uid ?? m.governor_id);
      const name = String(m.nick_name ?? "");
      players.set(id, { id, name, tag: abbr, power, kills: number(m.kills), tc: number(m.town_center_level) });
    }
    alliancesRead++;
    const cutoff = ranked(players)[TOP - 1]?.power ?? 0;
    const added = members.filter((m) => Number(m.power) > cutoff).length;
    quiet = players.size >= TOP && added === 0 ? quiet + 1 : 0;
    log(`${alliancesRead}/${alliances.length} [${abbr}] ${members.length} members, ${players.size} players`);
    if (quiet >= QUIET_LIMIT) break;
  }

  if (!players.size) throw new Error("No players were returned");
  for (const p of leaders) {
    const id = String(p.uid ?? p.governor_id);
    if (!players.has(id)) {
      players.set(id, { id, name: String(p.nick_name ?? ""), tag: "", power: Number(p.score), kills: null, tc: null });
    }
  }

  return { takenAt: new Date().toISOString(), alliancesRead, skipped, playersRead: players.size, players: ranked(players) };
}

const number = (value) => (value === undefined || value === null ? null : Number(value));

const ranked = (players) => [...players.values()].sort((a, b) => b.power - a.power);

/** Finds the list in a response, whichever key holds it. */
function rows(value) {
  if (Array.isArray(value)) return value;
  // Leaderboards nest their rows under boards[0]; rosters use members.
  const list = value && (value.boards?.[0]?.rows ?? value.members ?? value.rows);
  if (!Array.isArray(list)) throw new Error("MightPulse returned an unexpected response");
  return list;
}
