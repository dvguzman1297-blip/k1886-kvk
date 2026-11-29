/** When a Kingdom Power pull may run. Each one costs about 80 of MightPulse's 5,000 daily requests. */
const HOUR = 3_600_000;
export const COOLDOWN_MS = 6 * HOUR;
const RETRY_MS = HOUR / 4;
/** A pull still "running" after this long was cut off, for example by a server restart. */
export const STALE_MS = HOUR / 6;

export type PullRow = { status: "running" | "done" | "failed"; started_at: string; finished_at: string | null };

/** `latest` is the newest pull of any status. `nextAt` is null when no wait applies. */
export function pullState(latest: PullRow | null, now = Date.now()) {
  const idle = { running: false, failed: false, nextAt: null as number | null };
  if (!latest) return idle;
  if (latest.status === "running") {
    const running = now - Date.parse(latest.started_at) < STALE_MS;
    return { ...idle, running, failed: !running };
  }
  const failed = latest.status === "failed";
  const until = Date.parse(latest.finished_at ?? latest.started_at) + (failed ? RETRY_MS : COOLDOWN_MS);
  return { ...idle, failed, nextAt: until > now ? until : null };
}
