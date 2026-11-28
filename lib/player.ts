export const KINGDOM = 1886;

/** "TG3" stays as is; plain numbers (or a missing label) read as "TC 28". */
export function tcText(player: { tc_level: number; tc_label?: string | null }): string {
  const label = player.tc_label ?? String(player.tc_level);
  return /^\d/.test(label) ? `TC ${label}` : label;
}

export const tagText = (tag: string) => (tag ? `[${tag}]` : "");
