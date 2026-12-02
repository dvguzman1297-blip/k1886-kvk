/**
 * Saves the requests and appointments to backups/<timestamp>/*.json. Run `npm run backup`.
 * Uses the service-role key from .env.local. The backup holds Player IDs, so backups/ is not committed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { adminClient } from "./db.mjs";

const TABLES = ["prep_applications", "appointments_schedule"];
const PAGE = 1000;

async function readAll(db, table) {
  const order = table === "day_settings" ? "day_number" : "id";
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select("*").order(order).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

const db = adminClient();
const dir = `backups/${new Date().toISOString().replace(/[:.]/g, "-")}`;
mkdirSync(dir, { recursive: true });
for (const table of TABLES) {
  const rows = await readAll(db, table);
  writeFileSync(`${dir}/${table}.json`, JSON.stringify(rows, null, 1) + "\n");
  console.log(`${table}: ${rows.length} rows`);
}
console.log(`Saved to ${dir}`);
