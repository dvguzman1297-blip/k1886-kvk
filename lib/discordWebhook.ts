/**
 * Posts to the kingdom's Discord channel. Server only: the webhook URL is a secret.
 * Returns an error message, or null on success. Messages never ping anyone.
 */
export async function postToDiscord(messages: readonly string[]): Promise<string | null> {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return "DISCORD_WEBHOOK_URL is not set on the server.";

  for (const [i, content] of messages.entries()) {
    const sent = i ? ` ${i} of ${messages.length} parts were already posted.` : "";
    const send = () =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // An empty "parse" list stops @everyone, role and user mentions, whatever the text says.
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(10_000),
      });
    try {
      let response = await send();
      // Busy moments hit Discord's rate limit: wait as long as it asks, then try once more.
      if (response.status === 429) {
        const wait = Number(response.headers.get("retry-after")) || 1;
        await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 10) * 1000));
        response = await send();
      }
      if (!response.ok) return `Discord refused the message (status ${response.status}).${sent}`;
    } catch {
      return `Could not reach Discord.${sent}`;
    }
  }
  return null;
}
