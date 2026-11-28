import { afterEach, describe, expect, it, vi } from "vitest";
import { tcText } from "@/lib/player";
import { lookupPlayer, tcLabelFor } from "@/lib/playerLookup";

const flight = (body: object) => `0:{"a":"$@1"}\n1:${JSON.stringify(body)}\n`;
const reply = (text: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(text)));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MightPulse first", () => {
  const found = { player: { nick_name: "Aria", kid: 1886, town_center_level: 48, alliance: { abbr: "T86" } } };
  const route = (mightPulse: () => Response, kingshot: () => Response) => {
    vi.stubEnv("MIGHTPULSE_API_KEY", "kss_test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn(async (url: string | URL) => (String(url).includes("mightpulse") ? mightPulse() : kingshot()));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const kingshotFound = () => new Response(flight({ status: "success", player: { name: "Backup", kingdom: 1886, level: 45, levelLabel: "TG3" } }));
  const down = () => new Response("blocked", { status: 500 });

  it("uses it alone when it answers", async () => {
    const fetch = route(() => Response.json(found), down);
    expect(await lookupPlayer("123456")).toEqual({
      ok: true,
      player: { name: "Aria", kingdom: 1886, allianceTag: "T86", tcLevel: 48, tcLabel: "TG3-3" },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to kingshot.net", async () => {
    route(down, kingshotFound);
    expect(await lookupPlayer("123456")).toMatchObject({ ok: true, player: { name: "Backup" } });
  });

  it("reports unknown IDs and outages correctly", async () => {
    route(() => new Response("{}", { status: 404 }), down);
    expect(await lookupPlayer("123456")).toEqual({ ok: false, reason: "not_found" });
    route(down, down);
    expect(await lookupPlayer("123456")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("labels Town Center levels like the game", () => {
    expect([22, 30, 32, 35, 45, 46].map(tcLabelFor)).toEqual(["22", "30", "30-2", "TG1", "TG3", "TG3-1"]);
  });
});

describe("kingshot.net backup", () => {
  it("maps a found player", async () => {
    reply(flight({ status: "success", player: { name: "Aria", kingdom: 1886, level: 45, levelLabel: "TG3", alliance: { abbr: "T86" } } }));
    expect(await lookupPlayer("123456")).toEqual({
      ok: true,
      player: { name: "Aria", kingdom: 1886, allianceTag: "T86", tcLevel: 45, tcLabel: "TG3" },
    });
  });

  it("separates a wrong ID from an outage", async () => {
    reply(flight({ status: "error", errorKey: "PLAYER_NOT_FOUND" }));
    expect(await lookupPlayer("123456")).toEqual({ ok: false, reason: "not_found" });

    vi.spyOn(console, "error").mockImplementation(() => {});
    reply("<html>blocked</html>");
    expect(await lookupPlayer("123456")).toEqual({ ok: false, reason: "unavailable" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await lookupPlayer("123456")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("formats the TC label", () => {
    expect(tcText({ tc_level: 45, tc_label: "TG3" })).toBe("TG3");
    expect(tcText({ tc_level: 28, tc_label: "28" })).toBe("TC 28");
    expect(tcText({ tc_level: 25, tc_label: null })).toBe("TC 25");
  });
});
