"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Resources } from "@/lib/calculator";
import { announcingChanges } from "@/lib/announce";
import { countSpeedups, isTroopLevel, isTroopMode, resourcesForDay, type SpeedupUse } from "@/lib/dayResources";
import { startedSlots } from "@/lib/event";
import { KINGDOM } from "@/lib/player";
import { isPlayerId, lookupPlayer, type LookedUpPlayer, type LookupResult } from "@/lib/playerLookup";
import { publicError } from "@/lib/publicError";
import { makeLimiter } from "@/lib/rateLimit";
import { TIME_SLOTS, isTimeSlot } from "@/lib/slots";
import { runAutoAssign } from "@/lib/runAutoAssign";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { hasSlots, isDay, isTitleAllowed } from "@/lib/titles";

/** Typed by hand only when the lookup service cannot be reached. */
export interface ManualDetails {
  inGameName: string;
  allianceTag: string;
  tcLevel: number;
}

export interface ApplicationInput {
  playerId: string;
  manual: ManualDetails | null;
  day: number;
  /** Null, with no slots, on days without titles. */
  title: string | null;
  slots: string[];
  resources: Resources;
  /** Day 4 only: the troop level trained or promoted to, and how. */
  troopLevel: number | null;
  troopMode: string | null;
  /** Speedups of each type the day counts. */
  ownSpeedupsMins: Partial<Record<SpeedupUse, number>>;
  /** Day 1: the player will also spend research speedups that day. */
  researchOnDayOne: boolean;
  /** All general speedups, and what the player will use them for. */
  generalSpeedupsMins: number;
  generalSpeedupsUses: string[];
  /** Storage object path returned by the browser upload. */
  imagePath: string | null;
}

export type SubmitResult = { ok: true; message: string } | { ok: false; error: string; allowManual?: boolean };

export type FindResult =
  | { ok: true; player: LookedUpPlayer }
  | { ok: false; error: string; allowManual: boolean };

const rateLimited = makeLimiter(20);

const fail = (error: string, allowManual = false) => ({ ok: false as const, error, allowManual });
const WRONG_KINGDOM = (kingdom: number) => `That player is in Kingdom ${kingdom}. Only Kingdom ${KINGDOM} can apply.`;
const NOT_FOUND = "Player not found. Check your Player ID.";

async function limitedLookup(playerId: string): Promise<LookupResult | "limited"> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  return rateLimited(ip) ? "limited" : lookupPlayer(playerId);
}

/** Preview shown to the player before they submit. */
export async function findPlayer(playerId: string): Promise<FindResult> {
  if (!isPlayerId(playerId)) return fail("Enter your numeric Player ID.");
  const result = await limitedLookup(playerId);
  if (result === "limited") return fail("Too many lookups. Wait a minute and try again.");
  if (!result.ok) {
    return result.reason === "not_found"
      ? fail(NOT_FOUND)
      : fail("The player lookup is unavailable. Enter your details by hand.", true);
  }
  if (result.player.kingdom !== KINGDOM) return fail(WRONG_KINGDOM(result.player.kingdom));
  return result;
}

export async function submitApplication(input: ApplicationInput): Promise<SubmitResult> {
  const slotted = hasSlots(input.day);
  const slots = slotted ? [...new Set(Array.isArray(input.slots) ? input.slots : [])] : [];
  if (!isPlayerId(input.playerId)) return fail("Enter your numeric Player ID.");
  if (!isDay(input.day)) return fail("Choose a prep day.");
  if (slotted && !isTitleAllowed(input.day, input.title ?? "")) return fail("That title is not available on this day.");
  if (slotted && (slots.length === 0 || !slots.every(isTimeSlot))) return fail("Select at least one valid time slot.");

  const troops = input.day === 4;
  if (troops && !(isTroopLevel(input.troopLevel) && isTroopMode(input.troopMode))) {
    return fail("Choose your troop level and whether you train, promote or both.");
  }

  // Worked out here, so the browser never supplies a counted total.
  const speedups = countSpeedups(input.day, {
    own: input.ownSpeedupsMins,
    generalMins: input.generalSpeedupsMins,
    uses: input.generalSpeedupsUses,
    researchOnDayOne: input.researchOnDayOne,
  });
  if (speedups.general_speedups_mins > 0 && speedups.general_speedups_uses.length === 0) {
    return fail("Tick what you will use your general speedups for.");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Your session expired. Reload the page and submit again.");

  const admin = createAdminClient();
  if (!admin) {
    console.error("SUPABASE_SERVICE_ROLE_KEY is not set");
    return fail("Applications are unavailable right now. Tell your admin.");
  }

  const existing = await admin.from("profiles").select("player_id, verified").eq("id", user.id).maybeSingle();
  if (existing.error) return fail(publicError(existing.error));
  // One identity, one Player ID: otherwise earlier applications would be renamed.
  if (existing.data?.player_id && existing.data.player_id !== input.playerId) {
    return fail(
      user.is_anonymous
        ? "This browser belongs to another Player ID. Reload the page and submit again."
        : `Your staff account is registered to Player ID ${existing.data.player_id}. Sign out to apply for someone else.`,
    );
  }

  // Never trust player details from the browser: look the ID up again.
  const result = await limitedLookup(input.playerId);
  if (result === "limited") return fail("Too many requests. Wait a minute and try again.");

  let details: { in_game_name: string; alliance_tag: string; tc_level: number; tc_label: string | null; verified: boolean } | null = null;
  if (result.ok) {
    const p = result.player;
    if (p.kingdom !== KINGDOM) return fail(WRONG_KINGDOM(p.kingdom));
    details = { in_game_name: p.name, alliance_tag: p.allianceTag, tc_level: p.tcLevel, tc_label: p.tcLabel, verified: true };
  } else if (result.reason === "not_found") {
    return fail(NOT_FOUND);
  } else if (!existing.data?.verified) {
    // Lookup is down and this player was never checked: accept hand-typed details, marked unverified.
    const name = String(input.manual?.inGameName ?? "").trim();
    const tag = String(input.manual?.allianceTag ?? "").trim();
    const tc = Number(input.manual?.tcLevel);
    if (!name || [...name].length > 40 || [...tag].length > 10 || !Number.isInteger(tc) || tc < 1 || tc > 200) {
      return fail("The player lookup is unavailable. Enter your name and TC level by hand.", true);
    }
    details = { in_game_name: name, alliance_tag: tag, tc_level: tc, tc_label: null, verified: false };
  }

  if (details) {
    // "role" is deliberately omitted: new rows default to player, existing roles are kept.
    const saved = await admin
      .from("profiles")
      .upsert({ id: user.id, player_id: input.playerId, ...details }, { onConflict: "id" });
    if (saved.error) return fail(publicError(saved.error));
  }

  const resources = resourcesForDay(input.day, { ...input.resources, speedups_mins: speedups.speedups_mins });
  const { written, error, setting, planError } = await announcingChanges(input.day, async () => {
    // Let a player change an automatically assigned application: release it, then re-plan below.
    // (Frozen days, locked slots and staff assignments are left alone.)
    const setting = await admin.from("day_settings").select("auto_assign").eq("day_number", input.day).maybeSingle();
    const openFrom = startedSlots(input.day, Date.now());
    if (setting.data?.auto_assign && openFrom < TIME_SLOTS.length) {
      await admin
        .from("appointments_schedule")
        .delete()
        .eq("user_id", user.id)
        .eq("day_number", input.day)
        .eq("source", "auto")
        .eq("is_locked", false)
        // A slot that has started is history, not something to release.
        .gte("time_slot", TIME_SLOTS[openFrom]);
    }

    // Applications are written as the player, so row-level security applies.
    const { data: written, error } = await supabase.rpc("submit_application", {
      p_day: input.day,
      p_title: slotted ? input.title : null,
      p_slots: slots,
      p_resources: {
        ...resources,
        ...speedups,
        troop_level: troops ? input.troopLevel : 0,
        troop_mode: troops ? input.troopMode : null,
      },
      p_image: input.imagePath,
    });
    // Re-plan even after a failure, to restore anything released above.
    return { written, error, setting, planError: await runAutoAssign(input.day) };
  });
  if (error) return fail(publicError(error));
  if (!slotted) {
    revalidatePath("/", "layout");
    return { ok: true, message: `Saved your Day ${input.day} resources.` };
  }

  const mine = await admin
    .from("appointments_schedule")
    .select("time_slot, assigned_title")
    .eq("user_id", user.id)
    .eq("day_number", input.day)
    .order("time_slot");
  const assigned = (mine.data ?? [])
    .map((a) => `${a.assigned_title} at ${a.time_slot} UTC${slots.includes(a.time_slot) ? "" : " (a later time than you chose, as yours were taken)"}`)
    .join(", ");

  revalidatePath("/", "layout");
  const count = Number(written);
  const skipped = slots.length - count;
  return {
    ok: true,
    message:
      `Submitted ${count} slot${count === 1 ? "" : "s"} for Day ${input.day}.` +
      (assigned ? ` You currently have ${assigned}.` : planError || !setting.data?.auto_assign ? "" : " No slot is free at your times yet.") +
      (skipped > 0 ? ` ${skipped} left unchanged because they were already approved or rejected.` : ""),
  };
}
