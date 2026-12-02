/**
 * The staff "Create appointment" form sends the same answers as the public form.
 * These check the server-side validation and that the columns it builds fit the real schema.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { applicationColumns, type AppointmentDetails } from "@/lib/appointmentDetails";
import { RESOURCE_KEYS, type Resources } from "@/lib/calculator";
import { dayPoints } from "@/lib/dayResources";

const empty = Object.fromEntries(RESOURCE_KEYS.map((k) => [k, 0])) as Resources;
const details = (over: Partial<AppointmentDetails> = {}): AppointmentDetails => ({
  resources: empty,
  ownSpeedupsMins: {},
  researchOnDayOne: false,
  generalSpeedupsMins: 0,
  generalSpeedupsUses: [],
  troopLevel: null,
  troopMode: null,
  ...over,
});
const cols = (day: number, d?: AppointmentDetails) => {
  const r = applicationColumns(day, d);
  if (!r.ok) throw new Error(r.error);
  return r.columns;
};

describe("applicationColumns", () => {
  it("adds nothing when staff skip the details", () => {
    expect(cols(1)).toEqual({});
  });

  it("requires troop level and mode on Day 4 only", () => {
    expect(applicationColumns(4, details())).toMatchObject({ ok: false });
    expect(applicationColumns(4, details({ troopLevel: 11 }))).toMatchObject({ ok: false });
    expect(applicationColumns(4, details({ troopLevel: 99, troopMode: "train" }))).toMatchObject({ ok: false });
    expect(cols(4, details({ troopLevel: 11, troopMode: "both" }))).toMatchObject({ troop_level: 11, troop_mode: "both" });
    expect(cols(1, details({ troopLevel: 11, troopMode: "both" }))).toMatchObject({ troop_level: 0, troop_mode: null });
  });

  it("requires a use for general speedups on days that let you choose", () => {
    const d = details({ generalSpeedupsMins: 1440 });
    expect(applicationColumns(1, d)).toMatchObject({ ok: false });
    expect(cols(1, { ...d, generalSpeedupsUses: ["construction"] })).toMatchObject({ speedups_mins: 1440 });
  });

  it("works out speedup totals itself and ignores forged ones", () => {
    const c = cols(1, details({ resources: { ...empty, speedups_mins: 999_999 }, ownSpeedupsMins: { construction: 100 } }));
    expect(c.speedups_mins).toBe(100);
  });

  it("zeroes resources the day does not count", () => {
    // Day 1 counts Truegold but not Truegold Dust.
    const c = cols(1, details({ resources: { ...empty, truegold_count: 4, truegold_dust_count: 50 } }));
    expect(c.truegold_count).toBe(4);
    expect(c.truegold_dust_count).toBe(0);
  });
});

describe("saved by staff", () => {
  const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable
      as $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated;
    grant select, insert on storage.objects to authenticated;
    grant usage on sequence storage.objects_id_seq to authenticated;
  `;
  const USER = "00000000-0000-0000-0000-0000000000a1";
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(STUBS);
    await db.exec(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"));
    await db.query(`insert into auth.users (id) values ($1)`, [USER]);
    await db.exec("set role service_role");
    await db.query(
      `insert into "kvk-1886".profiles (id, player_id, in_game_name, alliance_tag, tc_level, tc_label, verified)
       values ($1, '1001', 'Walk-in', 'ABC', 30, 'TC30', true)`,
      [USER],
    );
    await db.exec("reset role");
  });

  it("inserts the built columns as a real application with matching points", async () => {
    const columns = cols(
      4,
      details({
        resources: { ...empty, mithril_count: 7 },
        ownSpeedupsMins: { training: 2880 },
        troopLevel: 10,
        troopMode: "promote",
      }),
    );
    const row = { user_id: USER, day_number: 4, time_slot: "05:00", requested_title: "Chief Minister", ...columns };
    const keys = Object.keys(row);
    await db.exec("set role service_role");
    await db.query(
      `insert into "kvk-1886".prep_applications (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
      Object.values(row),
    );
    await db.exec("reset role");
    const { rows } = await db.query<Record<string, string>>(
      `select * from "kvk-1886".prep_applications where user_id = $1 and time_slot = '05:00'`,
      [USER],
    );
    expect(rows[0]).toMatchObject({ troop_mode: "promote", status: "pending" });
    expect(Number(rows[0].troop_level)).toBe(10);
    expect(Number(rows[0].speedups_mins)).toBe(2880);
    expect(Number(rows[0].calculated_prep_points)).toBe(dayPoints(4, columns as Partial<Resources>));
  });
});
