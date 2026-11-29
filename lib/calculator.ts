/**
 * KvK Prep Phase point calculator.
 * Keys match the columns of "kvk-1886".prep_applications; multipliers mirror the
 * generated column in supabase/schema.sql (the database value is authoritative).
 */
import { isShownItem } from "@/lib/focus";

export const POINT_VALUES = {
  speedups_mins: 30,
  truegold_count: 2_000,
  truegold_dust_count: 1_000,
  tempered_truegold_count: 30_000,
  mithril_count: 40_000,
  forgehammers_count: 4_000,
  widgets_count: 8_000,
  common_taming_marks: 1_150,
  advanced_taming_marks: 15_000,
  rare_hero_shards: 350,
  epic_hero_shards: 1_220,
  mythic_hero_shards: 3_040,
  roulette_spins: 8_000,
  master_emblems_count: 6_000,
  master_manuscripts_count: 60,
  // Governor materials are shown to staff but not ranked: their score depends on the level upgraded.
  charm_guides_count: 0,
  charm_designs_count: 0,
  satin_count: 0,
  gilded_threads_count: 0,
  artisans_visions_count: 0,
} as const;

export type ResourceKey = keyof typeof POINT_VALUES;
export type Resources = Record<ResourceKey, number>;

export const RESOURCE_KEYS = Object.keys(POINT_VALUES) as ResourceKey[];

/** Same upper bound as the database check constraints. */
export const MAX_QUANTITY = 1_000_000_000;

export const RESOURCE_LABELS: Record<ResourceKey, { label: string; short: string }> = {
  speedups_mins: { label: "Speedups (minutes)", short: "Speedups" },
  truegold_count: { label: "Truegold", short: "TG" },
  truegold_dust_count: { label: "Truegold Dust", short: "TG Dust" },
  tempered_truegold_count: { label: "Tempered Truegold", short: "Tempered TG" },
  mithril_count: { label: "Mithril", short: "Mithril" },
  forgehammers_count: { label: "Hero Gear Forgehammer", short: "Hammers" },
  widgets_count: { label: "Exclusive Gear Widget", short: "Widgets" },
  common_taming_marks: { label: "Common Taming Mark", short: "Common Marks" },
  advanced_taming_marks: { label: "Advanced Taming Mark", short: "Adv. Marks" },
  rare_hero_shards: { label: "Rare Hero Shards", short: "Rare Shards" },
  epic_hero_shards: { label: "Epic Hero Shards", short: "Epic Shards" },
  mythic_hero_shards: { label: "Mythic Hero Shards", short: "Mythic Shards" },
  roulette_spins: { label: "Hero Roulette Spin", short: "Spins" },
  master_emblems_count: { label: "Master Emblem", short: "Emblems" },
  master_manuscripts_count: { label: "Master's Manuscript", short: "Manuscripts" },
  charm_guides_count: { label: "Charm Guide", short: "Guides" },
  charm_designs_count: { label: "Charm Design", short: "Designs" },
  satin_count: { label: "Satin", short: "Satin" },
  gilded_threads_count: { label: "Gilded Threads", short: "Threads" },
  artisans_visions_count: { label: "Artisan's Vision", short: "Visions" },
};

export const RESOURCE_GROUPS: { title: string; keys: ResourceKey[] }[] = [
  { title: "Truegold", keys: ["truegold_count", "truegold_dust_count", "tempered_truegold_count"] },
  { title: "Gear", keys: ["mithril_count", "forgehammers_count", "widgets_count"] },
  { title: "Pets", keys: ["common_taming_marks", "advanced_taming_marks"] },
  { title: "Masters", keys: ["master_emblems_count", "master_manuscripts_count"] },
  { title: "Governor Charms", keys: ["charm_guides_count", "charm_designs_count"] },
  { title: "Governor Gear", keys: ["satin_count", "gilded_threads_count", "artisans_visions_count"] },
  {
    title: "Heroes",
    keys: ["rare_hero_shards", "epic_hero_shards", "mythic_hero_shards", "roulette_spins"],
  },
];

/** Coerce any input (string, NaN, negative, huge) to a safe whole quantity. */
export function sanitizeCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[,\s_]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), MAX_QUANTITY);
}

export function emptyResources(): Resources {
  return Object.fromEntries(RESOURCE_KEYS.map((k) => [k, 0])) as Resources;
}

export function normalizeResources(input: Partial<Record<ResourceKey, unknown>>): Resources {
  return Object.fromEntries(RESOURCE_KEYS.map((k) => [k, sanitizeCount(input[k])])) as Resources;
}

export function durationToMinutes(days: unknown, hours: unknown, mins: unknown): number {
  return sanitizeCount(
    sanitizeCount(days) * 1440 + sanitizeCount(hours) * 60 + sanitizeCount(mins),
  );
}

export function minutesToDuration(total: number) {
  const t = sanitizeCount(total);
  return { days: Math.floor(t / 1440), hours: Math.floor((t % 1440) / 60), mins: t % 60 };
}

export function formatDuration(total: number): string {
  const { days, hours, mins } = minutesToDuration(total);
  return [days && `${days}d`, hours && `${hours}h`, mins && `${mins}m`].filter(Boolean).join(" ") || "0m";
}

export function calculatePrepPoints(input: Partial<Record<ResourceKey, unknown>>): number {
  const r = normalizeResources(input);
  return RESOURCE_KEYS.reduce((sum, k) => sum + r[k] * POINT_VALUES[k], 0);
}

/** Non-zero resources with their contribution, biggest first. */
export function pointBreakdown(input: Partial<Record<ResourceKey, unknown>>) {
  const r = normalizeResources(input);
  return RESOURCE_KEYS.filter((k) => r[k] > 0)
    .map((key) => ({ key, quantity: r[key], points: r[key] * POINT_VALUES[key] }))
    .sort((a, b) => b.points - a.points);
}

/** "Speedups 12d 4h · Mithril 20 · TG 500 · +2 more" */
export function summarizeItems(input: Partial<Record<ResourceKey, unknown>>, limit = 4): string {
  const items = pointBreakdown(input).filter(({ key }) => isShownItem(key));
  if (items.length === 0) return "No items declared";
  const shown = items.slice(0, limit).map(({ key, quantity }) => {
    const value = key === "speedups_mins" ? formatDuration(quantity) : quantity.toLocaleString("en-US");
    return `${RESOURCE_LABELS[key].short} ${value}`;
  });
  if (items.length > limit) shown.push(`+${items.length - limit} more`);
  return shown.join(" · ");
}

/** "general 10d (of 30d split across construction, research, training) · construction 2d" */
export function speedupSummary(
  app: {
    speedups_mins: number;
    day_speedups_mins: number;
    general_speedups_mins?: number;
    general_speedups_uses?: string[];
    research_speedups_mins?: number;
  },
  dayTypes: readonly string[],
): string {
  const declared = app.general_speedups_mins ?? 0;
  const uses = app.general_speedups_uses ?? [];
  // Nothing to explain when it all went to one use.
  const split = declared > 0 && uses.length > 1 ? ` (of ${formatDuration(declared)} split across ${uses.join(", ")})` : "";
  // Set only on Day 1 applications that include research: all minutes going to research.
  const research = app.research_speedups_mins ?? 0;
  const note = research > 0 ? ` · of the total, ${formatDuration(research)} is research` : "";
  return `general ${formatDuration(app.speedups_mins - app.day_speedups_mins)}${split} · ${dayTypes.join(" + ")} ${formatDuration(app.day_speedups_mins)}${note}`;
}

export function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}

export function formatCompactPoints(points: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(points);
}
