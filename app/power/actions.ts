"use server";

import { createHmac } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { logAction } from "@/lib/audit";
import { getViewer } from "@/lib/auth";
import { STALE_MS, pullState, type PullRow } from "@/lib/powerPull";
import { publicError } from "@/lib/publicError";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildSnapshot, createGet } from "@/scripts/power-stats.mjs";

export type PullResult = { error?: string };

/** Starts a pull in the background. Admins only: it spends the shared MightPulse quota. */
export async function refreshPower(): Promise<PullResult> {
  const { isAdmin } = await getViewer();
  if (!isAdmin) return { error: "Only an admin can do that." };
  const key = process.env.MIGHTPULSE_API_KEY;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const admin = createAdminClient();
  if (!key || !secret || !admin) return { error: "MIGHTPULSE_API_KEY or SUPABASE_SERVICE_ROLE_KEY is not set." };
  const table = () => admin.from("power_snapshots");

  const stale = await table()
    .update({ status: "failed", finished_at: new Date().toISOString() })
    .eq("status", "running")
    .lt("started_at", new Date(Date.now() - STALE_MS).toISOString());
  if (stale.error) return { error: publicError(stale.error) };

  const latest = await table().select("status, started_at, finished_at").order("started_at", { ascending: false }).limit(1);
  if (latest.error) return { error: publicError(latest.error) };
  const state = pullState((latest.data[0] as PullRow | undefined) ?? null);
  if (state.running) return { error: "A refresh is already running." };
  if (state.nextAt) return { error: "The rankings were refreshed recently. Try again later." };

  const started = await table().insert({ status: "running" }).select("id").single();
  // 23505 = unique violation: someone else started one a moment ago.
  if (started.error) {
    return { error: started.error.code === "23505" ? "A refresh is already running." : publicError(started.error) };
  }

  await logAction("Refreshed power rankings");

  after(async () => {
    const finish = async (values: { status: "done" | "failed"; data?: object }) => {
      const { error } = await table()
        .update({ ...values, finished_at: new Date().toISOString() })
        .eq("id", started.data.id);
      if (error) console.error("Could not save the power snapshot:", error.message);
    };
    try {
      // Kept under MightPulse's 60 a minute, which Player ID lookups share. The page allows 300 s.
      const get = createGet({ key, base: process.env.MIGHTPULSE_URL || undefined, pauseMs: 1500, timeLimitMs: 280_000 });
      const snapshot = await buildSnapshot(get);
      // Account ids are scrambled with a server secret: enough to match players between pulls, and no more.
      const players = snapshot.players.map(({ id, ...player }) => ({
        ...player,
        key: createHmac("sha256", secret).update(`power:${id}`).digest("hex").slice(0, 32),
      }));
      await finish({ status: "done", data: { ...snapshot, players } });
    } catch (error) {
      console.error("Power refresh failed:", error instanceof Error ? error.message : error);
      await finish({ status: "failed" });
    }
  });

  revalidatePath("/power");
  return {};
}
