import { afterEach, describe, expect, it, vi } from "vitest";
import { postToDiscord } from "@/lib/discordWebhook";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("discord webhook", () => {
  it("sends each part with mentions switched off", async () => {
    vi.stubEnv("DISCORD_WEBHOOK_URL", "https://discord.test/hook");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await postToDiscord(["@everyone one", "two"])).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ content: "@everyone one", allowed_mentions: { parse: [] } });
  });

  it("reports failures without revealing the URL, and stops", async () => {
    vi.stubEnv("DISCORD_WEBHOOK_URL", "https://discord.test/secret-token");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const message = await postToDiscord(["a", "b", "c"]);
    expect(message).toBe("Discord refused the message (status 404). 1 of 3 parts were already posted.");
    expect(message).not.toContain("secret");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says when it is not configured", async () => {
    vi.stubEnv("DISCORD_WEBHOOK_URL", "");
    expect(await postToDiscord(["a"])).toMatch(/not set/);
  });
});
