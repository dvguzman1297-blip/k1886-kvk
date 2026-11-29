/**
 * Saves the top 1000 players by personal power to data/power-snapshot.json, which /power shows until
 * the first refresh from the page. Run `npm run power`. Takes a few minutes.
 *
 * MightPulse's player leaderboard stops at 100, so the list is built from alliance rosters.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { KINGDOM_ID, TOP, buildSnapshot, createGet } from "./power-stats.mjs";

const key = process.env.MIGHTPULSE_API_KEY;
if (!key) throw new Error("MIGHTPULSE_API_KEY is not set (.env.local)");

const get = createGet({ key, base: process.env.MIGHTPULSE_URL || undefined });
const snapshot = await buildSnapshot(get, (line) => console.log(line));
// The file is committed to Git, so account ids are left out.
const players = snapshot.players.slice(0, TOP).map(({ name, tag, power }) => ({ name, tag, power }));
mkdirSync("data", { recursive: true });
writeFileSync("data/power-snapshot.json", JSON.stringify({ ...snapshot, players }, null, 1) + "\n");
console.log(`Saved the top ${players.length} for kingdom ${KINGDOM_ID} to data/power-snapshot.json`);
