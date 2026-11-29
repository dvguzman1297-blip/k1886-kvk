import { DAY_CONFIG, parseDay } from "@/lib/titles";

export interface PingLine {
  in_game_name: string;
  alliance_tag: string;
  assigned_title: string;
  time_slot: string;
}

const DISCORD_MESSAGE_LIMIT = 2000;

/**
 * Player names are untrusted: strip "@" and "<>" so a name cannot become
 * @everyone / a role mention, and escape markdown.
 */
export function escapeDiscord(text: string): string {
  return text
    .replace(/[@<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([\\*_~`|])/g, "\\$1");
}

/** "@Name [TAG]", safe to paste. */
export function playerHandle(p: { in_game_name: string; alliance_tag: string }): string {
  let name = escapeDiscord(p.in_game_name) || "Player";
  // "@everyone" / "@here" would ping the whole server.
  if (/^(everyone|here)\b/i.test(name)) name = `Player ${name}`;
  const tag = escapeDiscord(p.alliance_tag);
  return `@${name}${tag ? ` [${tag}]` : ""}`;
}

export function pingLine(p: PingLine): string {
  const what = p.assigned_title === "Turn" ? "You have a **turn**" : `You are assigned as **${p.assigned_title}**`;
  return `${playerHandle(p)} - ${what} at **${p.time_slot} UTC**`;
}

/** Joins lines under a header, splitting to respect Discord's limit. */
export function splitMessages(header: string, lines: readonly string[]): string[] {
  const messages: string[] = [];
  let current = header;
  for (const line of lines) {
    if (current.length + line.length + 1 > DISCORD_MESSAGE_LIMIT) {
      messages.push(current);
      current = line;
    } else {
      current += `\n${line}`;
    }
  }
  messages.push(current);
  return messages;
}

/** Ready-to-paste messages, split to respect Discord's 2000 character limit. */
export function discordMessages(day: number, lines: readonly PingLine[]): string[] {
  if (lines.length === 0) return [];
  const d = parseDay(day);
  const header = `## 👑 Kingdom 1886 · KvK Prep Day ${d} — ${DAY_CONFIG[d].focus}`;
  const sorted = [...lines].sort(
    (a, b) => a.time_slot.localeCompare(b.time_slot) || a.assigned_title.localeCompare(b.assigned_title),
  );
  return splitMessages(header, sorted.map(pingLine));
}
