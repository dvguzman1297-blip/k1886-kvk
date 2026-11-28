/**
 * Player ID lookup. Server only.
 *
 * 1. MightPulse (https://api.mightpulse.com), when MIGHTPULSE_API_KEY is set.
 * 2. kingshot.net, ported from the Kingdom 1886 transfer portal, as the backup.
 *
 * Neither is official. kingshot.net is an unofficial endpoint: kingshot.net exposes the lookup as a Next.js Server Action whose ID
 * changes when they redeploy. A new ID is discovered automatically; set LOOKUP_ACTION_ID to pin one.
 */
const LOOKUP_URL = process.env.PLAYER_LOOKUP_URL || "https://kingshot.net/gift-codes/redeem";
const ENV_ACTION_ID = process.env.LOOKUP_ACTION_ID;
const USER_AGENT = "Mozilla/5.0 (compatible; KvKAppointments/1.0)";

let actionId = ENV_ACTION_ID || "40a5dcfd4f441cc26a4b660237cd6fa6a87bf8e4cc";

export interface LookedUpPlayer {
  name: string;
  kingdom: number;
  allianceTag: string;
  tcLevel: number;
  tcLabel: string | null;
}

export type LookupResult =
  | { ok: true; player: LookedUpPlayer }
  /** "unavailable" means we could not check, not that the ID is wrong. */
  | { ok: false; reason: "not_found" | "unavailable" };

export const isPlayerId = (value: unknown): value is string => typeof value === "string" && /^\d{3,20}$/.test(value);

const clip = (value: unknown, max: number) => [...String(value ?? "").trim()].slice(0, max).join("");

async function discoverActionId(): Promise<string | null> {
  const options = () => ({
    headers: { "User-Agent": USER_AGENT },
    cache: "no-store" as const,
    signal: AbortSignal.timeout(10_000),
  });
  const html = await (await fetch(LOOKUP_URL, options())).text();
  const chunk = html.match(/\/_next\/static\/chunks\/app\/[^"']*gift-codes\/redeem\/page-[0-9a-f]+\.js/)?.[0];
  if (!chunk) return null;
  const js = await (await fetch(new URL(chunk, LOOKUP_URL).href, options())).text();
  return js.match(/createServerReference\)?\("([0-9a-f]{40,})"[^)]*"lookupPlayer"\)/)?.[1] ?? null;
}

interface FlightResult {
  status: string;
  errorKey?: string;
  player?: {
    name?: string;
    kingdom?: number;
    level?: number;
    levelLabel?: string;
    alliance?: { abbr?: string } | null;
  };
}

/** The response is an RSC stream with lines like `1:{...json}`; find the one carrying `status`. */
function parseFlight(text: string): FlightResult | null {
  for (const line of text.split("\n")) {
    const match = line.match(/^\d+:(\{.*\})\s*$/);
    if (!match) continue;
    try {
      const value = JSON.parse(match[1]);
      if (value && typeof value === "object" && "status" in value) return value as FlightResult;
    } catch {
      // Not a JSON line.
    }
  }
  return null;
}

async function callAction(id: string, playerId: string) {
  const response = await fetch(LOOKUP_URL, {
    method: "POST",
    headers: {
      Accept: "text/x-component",
      "Content-Type": "text/plain;charset=UTF-8",
      "Next-Action": id,
      Origin: new URL(LOOKUP_URL).origin,
      Referer: LOOKUP_URL,
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify([playerId]),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  return parseFlight(await response.text());
}

/** Kingshot numbers levels past 30 as 30-1…30-4, then five steps per Truegold tier (35 = TG1, 45 = TG3). */
export function tcLabelFor(level: number): string | null {
  if (level < 1) return null;
  if (level <= 30) return String(level);
  if (level < 35) return `30-${level - 30}`;
  const step = (level - 35) % 5;
  return `TG${Math.floor((level - 35) / 5) + 1}${step ? `-${step}` : ""}`;
}

const toLevel = (value: unknown) => {
  const level = Math.trunc(Number(value));
  return level >= 0 && level <= 200 ? level : 0;
};

async function fromMightPulse(playerId: string, key: string): Promise<LookupResult> {
  const base = process.env.MIGHTPULSE_URL || "https://api.mightpulse.com";
  try {
    const response = await fetch(`${base}/v1/players/${playerId}?include=base`, {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": USER_AGENT },
      cache: "no-store",
      // Players it has never seen are fetched from the game during the call.
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) return { ok: false, reason: "not_found" };
    if (!response.ok) {
      console.error("MightPulse lookup failed with status", response.status);
      return { ok: false, reason: "unavailable" };
    }
    const p = ((await response.json()) as { player?: Record<string, unknown> }).player;
    const name = clip(p?.nick_name, 40);
    const kingdom = Number(p?.kid);
    if (!p || !name || !Number.isInteger(kingdom) || kingdom <= 0) {
      console.error("MightPulse returned an unexpected response");
      return { ok: false, reason: "unavailable" };
    }
    const tcLevel = toLevel(p.town_center_level);
    const alliance = p.alliance as { abbr?: string } | null | undefined;
    return {
      ok: true,
      player: { name, kingdom, allianceTag: clip(alliance?.abbr, 10), tcLevel, tcLabel: tcLabelFor(tcLevel) },
    };
  } catch (error) {
    console.error("MightPulse lookup failed:", error instanceof Error ? error.message : error);
    return { ok: false, reason: "unavailable" };
  }
}

export async function lookupPlayer(playerId: string): Promise<LookupResult> {
  const key = process.env.MIGHTPULSE_API_KEY;
  if (!key) return fromKingshotNet(playerId);

  const primary = await fromMightPulse(playerId, key);
  if (primary.ok) return primary;
  const backup = await fromKingshotNet(playerId);
  // If the backup cannot check either, keep MightPulse's "no such player".
  return !backup.ok && backup.reason === "unavailable" ? primary : backup;
}

async function fromKingshotNet(playerId: string): Promise<LookupResult> {
  try {
    let result = await callAction(actionId, playerId);
    if (!result && !ENV_ACTION_ID) {
      // Unknown action id: kingshot.net was redeployed. Find the new one and retry once.
      const fresh = await discoverActionId().catch(() => null);
      if (fresh && fresh !== actionId) {
        actionId = fresh;
        result = await callAction(actionId, playerId);
      }
    }
    if (result?.errorKey === "PLAYER_NOT_FOUND" || result?.errorKey === "INVALID_PLAYER_ID") {
      return { ok: false, reason: "not_found" };
    }
    const p = result?.status === "success" ? result.player : undefined;
    const name = clip(p?.name, 40);
    const kingdom = Number(p?.kingdom);
    if (!p || !name || !Number.isInteger(kingdom)) {
      console.error("Player lookup returned an unexpected response", result?.errorKey ?? "");
      return { ok: false, reason: "unavailable" };
    }
    const tcLevel = toLevel(p.level);
    return {
      ok: true,
      player: {
        name,
        kingdom,
        allianceTag: clip(p.alliance?.abbr, 10),
        tcLevel,
        tcLabel: clip(p.levelLabel, 20) || null,
      },
    };
  } catch (error) {
    console.error("Player lookup failed:", error instanceof Error ? error.message : error);
    return { ok: false, reason: "unavailable" };
  }
}
