import { after } from "next/server";
import { postToDiscord } from "@/lib/discordWebhook";
import { changeMessages, diffSchedules, type Seat } from "@/lib/scheduleChanges";
import { createAdminClient } from "@/lib/supabase/admin";

/** Changes to a day run one at a time, so that two at once do not announce each other's slots. */
const queues = new Map<number, Promise<unknown>>();

const autoPostEnabled = () => Boolean(process.env.DISCORD_WEBHOOK_URL) && process.env.DISCORD_AUTO_POST !== "off";

/**
 * Runs something that may change a day's appointments, then posts each new, moved or lost slot to
 * Discord after the response is sent. A Discord problem never fails the change itself. Server only.
 */
export async function announcingChanges<T>(day: number, change: () => Promise<T>): Promise<T> {
  if (!autoPostEnabled()) return change();

  const run = (queues.get(day) ?? Promise.resolve()).then(async () => {
    const earlier = await snapshot(day);
    try {
      return await change();
    } finally {
      // Also after a failed change: part of it may have been saved.
      const later = earlier && (await snapshot(day));
      if (earlier && later) {
        const messages = changeMessages(day, diffSchedules(earlier, later));
        if (messages.length) {
          after(async () => {
            const failure = await postToDiscord(messages);
            if (failure) console.error("Discord auto-post failed:", failure);
          });
        }
      }
    }
  });
  queues.set(day, run.catch(() => undefined));
  return run;
}

async function snapshot(day: number): Promise<Seat[] | null> {
  try {
    const admin = createAdminClient();
    if (!admin) return null;
    const appointments = await admin.from("appointments_schedule").select("user_id, time_slot, assigned_title").eq("day_number", day);
    if (appointments.error) throw new Error(appointments.error.message);
    if (appointments.data.length === 0) return [];
    const profiles = await admin
      .from("profiles")
      .select("id, player_id, in_game_name, alliance_tag")
      .in("id", [...new Set(appointments.data.map((a) => a.user_id))]);
    if (profiles.error) throw new Error(profiles.error.message);
    const asked = await admin
      .from("prep_applications")
      .select("user_id, time_slot")
      .eq("day_number", day)
      .in("user_id", [...new Set(appointments.data.map((a) => a.user_id))]);
    if (asked.error) throw new Error(asked.error.message);
    const chosen = new Set(asked.data.map((a) => `${a.user_id} ${a.time_slot}`));
    const byId = new Map(profiles.data.map((p) => [p.id, p]));
    return appointments.data.flatMap((a) => {
      const p = byId.get(a.user_id);
      return p
        ? [{ player: p.player_id ?? p.id, in_game_name: p.in_game_name, alliance_tag: p.alliance_tag, time_slot: a.time_slot, assigned_title: a.assigned_title, outside: !chosen.has(`${a.user_id} ${a.time_slot}`) }]
        : [];
    });
  } catch (e) {
    console.error("Discord auto-post: could not read the schedule:", e instanceof Error ? e.message : e);
    return null;
  }
}
