/**
 * Item images in public/icons/. This is Kingshot artwork owned by Century Games, copied from
 * kingshot.net; it is not licensed to this project.
 */
import type { ResourceKey } from "@/lib/calculator";
import { cn } from "@/lib/utils";

export type IconName = ResourceKey | "construction" | "research" | "training";

const ICON_FILES: Partial<Record<IconName, string>> = {
  speedups_mins: "general-speedup",
  construction: "construction-speedup",
  research: "research-speedup",
  training: "training-speedup",
  truegold_count: "truegold",
  tempered_truegold_count: "tempered-truegold",
  truegold_dust_count: "truegold-dust",
};

/** Decorative: always pair it with a text label. Renders nothing for items without an image. */
export function ResourceIcon({ name, className }: { name: IconName; className?: string }) {
  const file = ICON_FILES[name];
  if (!file) return null;
  // Tiny local files, so next/image optimisation would add nothing.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/icons/${file}.png`} alt="" className={cn("size-5 shrink-0 object-contain", className)} />;
}
