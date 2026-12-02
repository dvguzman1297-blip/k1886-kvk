/**
 * Runs supabase/schema.sql in an in-process Postgres (PGlite) with minimal
 * stand-ins for Supabase's auth/storage schemas, then exercises RLS and rules.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { POINT_VALUES, RESOURCE_KEYS } from "@/lib/calculator";
import { DAYS, TITLES, isTitleAllowed, titlesForDay } from "@/lib/titles";
import { dayPoints, resourcesForDay } from "@/lib/dayResources";

const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage to anon, authenticated;
  grant select, insert on storage.objects to authenticated;
  grant usage on sequence storage.objects_id_seq to authenticated;
`;

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const MOJ = "00000000-0000-0000-0000-00000000000c";

let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? ""]);
  await db.exec(`set role ${uid ? "authenticated" : "anon"}`);
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('test.uid', '', false)`);
  }
}

const submit = (uid: string, day: number, title: string, slots: string[], resources: object, image: string | null = null) =>
  as<{ n: number }>(uid, `select "kvk-1886".submit_application($1, $2, $3::text[], $4::jsonb, $5) as n`, [
    day, title, slots, JSON.stringify(resources), image,
  ]);

const appId = async (user: string, day: number, slot: string, title = "Chief Minister") =>
  (
    await db.query<{ id: string }>(
      `select id from "kvk-1886".prep_applications
        where user_id = $1 and day_number = $2 and time_slot = $3 and requested_title = $4`,
      [user, day, slot, title],
    )
  ).rows[0].id;

const assign = (uid: string, app: string, slot: string, title = "Chief Minister", replace = false) =>
  as<{ id: string }>(uid, `select "kvk-1886".assign_appointment($1, $2, $3, $4) as id`, [app, slot, title, replace]);

const statusOf = async (id: string) =>
  (await db.query<{ status: string }>(`select status from "kvk-1886".prep_applications where id = $1`, [id])).rows[0].status;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  await db.exec(schema);
  await db.exec(schema); // must be re-runnable
  await db.query(`insert into auth.users (id) values ($1), ($2), ($3)`, [ALICE, BOB, MOJ]);
  for (const [id, name] of [[ALICE, "Alice"], [BOB, "Bob"], [MOJ, "Justice"]]) {
    // The server (service role) creates profiles from the Player ID lookup.
    await db.exec("set role service_role");
    await db.query(
      `insert into "kvk-1886".profiles (id, player_id, in_game_name, alliance_tag, tc_level, tc_label, verified)
       values ($1, $2, $3, 'WFP', 45, 'TG3', true)`,
      [id, `9000${id.slice(-1).charCodeAt(0)}`, name],
    );
    await db.exec("reset role");
  }
  await db.query(`update "kvk-1886".profiles set role = 'staff' where id = $1`, [MOJ]);
  await submit(ALICE, 4, "Chief Minister", ["02:00", "02:30"], { speedups_mins: 20000, day_speedups_mins: 5000 });
  await submit(BOB, 4, "Chief Minister", ["02:00"], { speedups_mins: 100 });
  await submit(BOB, 4, "Noble Advisor", ["02:00"], { speedups_mins: 100 });
});

describe("parity with TypeScript", () => {
  it("keeps and scores the same resources per day as the TypeScript", async () => {
    // A different quantity per field catches swapped multipliers.
    const all = Object.fromEntries(RESOURCE_KEYS.map((k, i) => [k, i + 3]));
    for (const day of DAYS) {
      await submit(ALICE, day, titlesForDay(day).at(-1)!, ["10:00"], all);
      const { rows } = await db.query<Record<string, string>>(
        `select * from "kvk-1886".prep_applications
          where user_id = $1 and day_number = $2 and time_slot = '10:00'`,
        [ALICE, day],
      );
      const expected = resourcesForDay(day, all);
      for (const key of RESOURCE_KEYS) expect(Number(rows[0][key]), `day ${day} ${key}`).toBe(expected[key]);
      expect(Number(rows[0].calculated_prep_points)).toBe(dayPoints(day, expected));
    }
    expect(Object.keys(POINT_VALUES)).toHaveLength(20);
  });

  it("schedules untitled turns on Days 3 and 5, one per window", async () => {
    await expect(submit(BOB, 3, "Chief Minister", ["01:00"], {})).rejects.toThrow(/prep_title_for_day/);
    await submit(BOB, 3, "Turn", ["01:00"], {});
    await submit(MOJ, 3, "Turn", ["01:00"], {});
    await assign(MOJ, await appId(BOB, 3, "01:00", "Turn"), "01:00", "Turn");
    await expect(assign(MOJ, await appId(MOJ, 3, "01:00", "Turn"), "01:00", "Turn")).rejects.toThrow(/already assigned/);
    await db.query(`delete from "kvk-1886".prep_applications where day_number = 3 and requested_title = 'Turn'`);
  });

  it("keeps troop level and mode on Day 4 only, within range", async () => {
    const read = async (day: number) =>
      (
        await db.query(
          `select troop_level as level, troop_mode as mode from "kvk-1886".prep_applications
            where user_id = $1 and day_number = $2 and time_slot = '15:00'`,
          [MOJ, day],
        )
      ).rows[0];
    const troops = { troop_level: 10, troop_mode: "promote" };
    await submit(MOJ, 4, "Chief Minister", ["15:00"], troops);
    await submit(MOJ, 1, "Chief Minister", ["15:00"], troops);
    expect(await read(4)).toEqual({ level: 10, mode: "promote" });
    expect(await read(1)).toEqual({ level: 0, mode: null });
    await expect(submit(MOJ, 4, "Chief Minister", ["15:30"], { troop_level: 12 })).rejects.toThrow(/prep_troop_level_check/);
    await expect(submit(MOJ, 4, "Chief Minister", ["15:30"], { troop_mode: "x" })).rejects.toThrow(/prep_troop_mode_check/);
    await db.query(`delete from "kvk-1886".prep_applications where user_id = $1`, [MOJ]);
  });

  it("rejects a day speedup share larger than the total", async () => {
    await expect(submit(ALICE, 1, "Chief Minister", ["11:00"], { speedups_mins: 5, day_speedups_mins: 6 })).rejects.toThrow(
      /prep_day_speedups_check/,
    );
  });

  it("stores the declared general speedups and their uses", async () => {
    const read = async (slot: string) =>
      (
        await db.query(
          `select general_speedups_mins::int as mins, general_speedups_uses as uses
             from "kvk-1886".prep_applications where user_id = $1 and day_number = 1 and time_slot = $2`,
          [ALICE, slot],
        )
      ).rows[0];
    const uses = ["construction", "research", "training"];
    await submit(ALICE, 1, "Chief Minister", ["12:00"], { speedups_mins: 10, general_speedups_mins: 30, general_speedups_uses: uses });
    expect(await read("12:00")).toEqual({ mins: 30, uses });
    await submit(ALICE, 1, "Chief Minister", ["12:30"], {});
    expect(await read("12:30")).toEqual({ mins: 0, uses: [] });
    await expect(submit(ALICE, 1, "Chief Minister", ["13:00"], { general_speedups_uses: ["gathering"] })).rejects.toThrow(
      /prep_general_uses_check/,
    );
  });

  it("allows the same titles per day as lib/titles.ts", async () => {
    for (const day of DAYS) {
      for (const title of TITLES) {
        const { rows } = await db.query<{ ok: boolean }>(`select "kvk-1886".title_allowed($1, $2) as ok`, [day, title]);
        expect(rows[0].ok, `day ${day} ${title}`).toBe(isTitleAllowed(day, title));
      }
    }
  });
});

describe("player permissions", () => {
  it("rejects unavailable titles and forged points", async () => {
    await expect(submit(ALICE, 1, "Noble Advisor", ["00:00"], {})).rejects.toThrow(/prep_title_for_day/);
    await expect(
      as(ALICE, `update "kvk-1886".prep_applications set calculated_prep_points = 999`),
    ).rejects.toThrow();
  });

  it("cannot write profiles, self-promote or self-approve", async () => {
    await expect(as(ALICE, `update "kvk-1886".profiles set in_game_name = 'King'`)).rejects.toThrow(/permission denied/);
    await expect(as(ALICE, `update "kvk-1886".profiles set verified = true`)).rejects.toThrow(/permission denied/);
    await expect(
      as(ALICE, `insert into "kvk-1886".profiles (id, in_game_name, tc_level) values ($1, 'x', 1)`, [ALICE]),
    ).rejects.toThrow(/permission denied/);
    // The role column is grantable, but row-level security limits it to King/Admin.
    await as(ALICE, `update "kvk-1886".profiles set role = 'admin' where id = $1`, [ALICE]);
    const { rows } = await db.query(`select role from "kvk-1886".profiles where id = $1`, [ALICE]);
    expect(rows).toEqual([{ role: "player" }]);
    await expect(as(ALICE, `update "kvk-1886".prep_applications set status = 'approved'`)).rejects.toThrow(/row-level security/);
  });

  it("sees only their own applications and profile", async () => {
    const apps = await as<{ user_id: string }>(ALICE, `select user_id from "kvk-1886".prep_applications`);
    expect(new Set(apps.rows.map((r) => r.user_id))).toEqual(new Set([ALICE]));
    expect((await as(ALICE, `select * from "kvk-1886".profiles`)).rows).toHaveLength(1);
  });

  it("cannot assign, and anonymous visitors cannot read applications", async () => {
    const id = await appId(ALICE, 4, "02:00");
    await expect(assign(ALICE, id, "02:00")).rejects.toThrow(/Only staff/);
    await expect(
      as(ALICE, `insert into "kvk-1886".appointments_schedule (application_id, user_id, day_number, time_slot, assigned_title)
                 values ($1, $2, 4, '02:00', 'Chief Minister')`, [id, ALICE]),
    ).rejects.toThrow(/row-level security/);
    await expect(as(null, `select * from "kvk-1886".prep_applications`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select * from "kvk-1886".profiles`)).rejects.toThrow(/permission denied/);
  });

  it("treats injection text as plain data", async () => {
    const attack = `'; drop table "kvk-1886".profiles; --`;
    await expect(submit(ALICE, 1, attack, ["00:00"], {})).rejects.toThrow(/violates check constraint/);
    await expect(submit(ALICE, 1, "Chief Minister", [attack], {})).rejects.toThrow(/time_slot/);
    await expect(submit(ALICE, 1, "Chief Minister", ["00:00"], { speedups_mins: "1; delete from x" })).rejects.toThrow(/bigint/);
    expect((await db.query(`select 1 from "kvk-1886".profiles`)).rows).toHaveLength(3);
  });

  it("ignores a forged submission time", async () => {
    await as(
      ALICE,
      `insert into "kvk-1886".prep_applications (user_id, day_number, time_slot, requested_title, created_at)
       values ($1, 2, '22:00', 'Chief Minister', '2000-01-01')`,
      [ALICE],
    );
    await as(ALICE, `update "kvk-1886".prep_applications set created_at = '2000-01-01' where time_slot = '22:00'`);
    const { rows } = await db.query(
      `select created_at > now() - interval '1 hour' as recent from "kvk-1886".prep_applications where time_slot = '22:00'`,
    );
    expect(rows).toEqual([{ recent: true }]);
  });

  it("keeps appointment rows, with their account ids, from other people", async () => {
    await expect(as(null, `select * from "kvk-1886".appointments_schedule`)).rejects.toThrow(/permission denied/);
    const id = await appId(ALICE, 4, "02:30");
    await assign(MOJ, id, "23:30");
    const read = async (user: string) =>
      (await as(user, `select 1 from "kvk-1886".appointments_schedule where application_id = $1`, [id])).rows.length;
    expect([await read(ALICE), await read(BOB), await read(MOJ)]).toEqual([1, 0, 1]);
    await as(MOJ, `delete from "kvk-1886".appointments_schedule where application_id = $1`, [id]);
  });

  it("replaces pending choices on resubmit, per day and title", async () => {
    expect((await submit(ALICE, 2, "Chief Minister", ["01:00", "01:30"], {})).rows[0].n).toBe(2);
    expect((await submit(ALICE, 2, "Chief Minister", ["05:00", "05:00"], {})).rows[0].n).toBe(1);
    const { rows } = await as(ALICE, `select time_slot from "kvk-1886".prep_applications where day_number = 2`);
    expect(rows).toEqual([{ time_slot: "05:00" }]);
  });

  it("keeps screenshots inside the player's own folder", async () => {
    await expect(submit(ALICE, 2, "Chief Minister", ["06:00"], {}, `${BOB}/x.png`)).rejects.toThrow(/own folder/);
    await expect(submit(ALICE, 2, "Chief Minister", ["06:00"], {}, `${ALICE}/../${BOB}/x.png`)).rejects.toThrow(/own folder/);
    const insert = `insert into storage.objects (bucket_id, name) values ('kvk-1886-verification', $1)`;
    await as(ALICE, insert, [`${ALICE}/ok.png`]);
    await expect(as(ALICE, insert, [`${BOB}/bad.png`])).rejects.toThrow(/row-level security/);
    expect((await as(BOB, `select * from storage.objects`)).rows).toHaveLength(0);
    expect((await as(MOJ, `select * from storage.objects`)).rows).toHaveLength(1);
  });
});

describe("manager scheduling", () => {
  it("assigns both titles in the same Day 4 window and approves the applications", async () => {
    const alice = await appId(ALICE, 4, "02:00");
    const bob = await appId(BOB, 4, "02:00", "Noble Advisor");
    await assign(MOJ, alice, "02:00");
    await assign(MOJ, bob, "02:00", "Noble Advisor");
    expect(await statusOf(alice)).toBe("approved");
    expect(await statusOf(bob)).toBe("approved");
  });

  it("prevents two holders of a title, and two titles for one player", async () => {
    const bobCm = await appId(BOB, 4, "02:00");
    await expect(assign(MOJ, bobCm, "02:00")).rejects.toThrow(/already assigned/);
    await expect(assign(MOJ, bobCm, "02:00", "Chief Minister", true)).rejects.toThrow(/appt_one_title_per_player/);
    // The failed replace must have rolled back.
    expect(await statusOf(await appId(ALICE, 4, "02:00"))).toBe("approved");
  });

  it("blocks a second title for the same Player ID on another device", async () => {
    const idOf = async (user: string) =>
      (await db.query<{ player_id: string }>(`select player_id from "kvk-1886".profiles where id = $1`, [user])).rows[0].player_id;
    const setId = (user: string, value: string) =>
      db.query(`update "kvk-1886".profiles set player_id = $1 where id = $2`, [value, user]);
    const original = await idOf(BOB);
    await setId(BOB, await idOf(ALICE));
    await submit(ALICE, 4, "Noble Advisor", ["07:00"], {});
    await submit(BOB, 4, "Chief Minister", ["07:00", "02:00"], {});
    await assign(MOJ, await appId(ALICE, 4, "07:00", "Noble Advisor"), "07:00", "Noble Advisor");
    await expect(assign(MOJ, await appId(BOB, 4, "07:00"), "07:00")).rejects.toThrow(/already holds a title/);
    await setId(BOB, original);
    await as(MOJ, `delete from "kvk-1886".appointments_schedule where time_slot = '07:00'`);
  });

  it("refuses titles the day does not offer", async () => {
    await submit(BOB, 1, "Chief Minister", ["03:00"], {});
    await expect(assign(MOJ, await appId(BOB, 1, "03:00"), "03:00", "Noble Advisor")).rejects.toThrow(/appt_title_for_day/);
  });

  it("exposes only assigned rows publicly", async () => {
    const { rows } = await as<{ in_game_name: string }>(null, `select * from "kvk-1886".get_public_schedule()`);
    expect(rows.map((r) => r.in_game_name).sort()).toEqual(["Alice", "Bob"]);
    expect(Object.keys(rows[0])).not.toContain("user_id");
    expect(Object.keys(rows[0])).not.toContain("player_id");
    expect(Object.keys(rows[0])).not.toContain("verification_image_url");
  });

  it("gives Player IDs of seated players to staff only", async () => {
    const ids = `select player_id from "kvk-1886".get_schedule_player_ids()`;
    expect((await as(MOJ, ids)).rows).toHaveLength(2);
    expect((await as(ALICE, ids)).rows).toHaveLength(0);
    await expect(as(null, ids)).rejects.toThrow(/permission denied/);
  });

  it("counts waiting players publicly without naming them", async () => {
    const count = async () =>
      (await as<{ day_number: number; players: number }>(null, `select day_number, players::int as players from "kvk-1886".get_public_waiting() where day_number = 4`)).rows;
    // Alice and Bob both hold a Day 4 slot, so their other requests do not count.
    expect(await count()).toEqual([]);
    await submit(MOJ, 4, "Chief Minister", ["12:00", "12:30"], {});
    expect(await count()).toEqual([{ day_number: 4, players: 1 }]);
    await as(MOJ, `delete from "kvk-1886".prep_applications where user_id = $1 and day_number = 4`, [MOJ]);
  });

  it("applies an automatic plan without touching staff or locked rows", async () => {
    const service = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
      await db.exec("set role service_role");
      try {
        return await db.query<T>(sql, params);
      } finally {
        await db.exec("reset role");
      }
    };
    const version = async () => (await service<{ v: string }>(`select "kvk-1886".schedule_version(2) as v`)).rows[0].v;
    const apply = async (plan: object[], v: string, force = false) =>
      (await service<{ ok: boolean }>(`select "kvk-1886".apply_auto_schedule(2, $1::jsonb, $2, $3) as ok`, [JSON.stringify(plan), v, force])).rows[0].ok;
    const sources = async () =>
      (await db.query<{ time_slot: string; source: string }>(`select time_slot, source from "kvk-1886".appointments_schedule where day_number = 2 order by time_slot, assigned_title`)).rows;

    await submit(MOJ, 2, "Chief Minister", ["13:00"], { speedups_mins: 10 });
    const mine = await appId(MOJ, 2, "13:00");
    const before = await sources();

    // Automatic assignment starts off: nobody is seated unless staff press "Run" (force).
    expect((await db.query(`select 1 from "kvk-1886".day_settings where auto_assign`)).rows).toHaveLength(0);
    const plan = [{ application_id: mine, time_slot: "13:00", assigned_title: "Chief Minister" }];
    expect(await apply(plan, await version())).toBe(false);
    expect(await sources()).toEqual(before);
    expect(await apply(plan, await version(), true)).toBe(true); // a one-off run
    expect(await sources()).toEqual([...before, { time_slot: "13:00", source: "auto" }]);
    expect((await db.query(`select 1 from "kvk-1886".day_settings where auto_assign`)).rows).toHaveLength(0);
    expect(await apply([], await version(), true)).toBe(true);
    expect(await sources()).toEqual(before);

    await as(MOJ, `update "kvk-1886".day_settings set auto_assign = true where day_number = 2`);
    expect(await apply([{ application_id: mine, time_slot: "13:00", assigned_title: "Chief Minister" }], "stale")).toBe(false);
    expect(await sources()).toEqual(before);

    expect(await apply([{ application_id: mine, time_slot: "13:00", assigned_title: "Chief Minister" }], await version())).toBe(true);
    expect(await sources()).toEqual([...before, { time_slot: "13:00", source: "auto" }]);
    expect(await statusOf(mine)).toBe("approved");

    // An empty plan removes only the automatic row.
    expect(await apply([], await version())).toBe(true);
    expect(await sources()).toEqual(before);
    expect(await statusOf(mine)).toBe("pending");

    // Appointments made by hand are re-planned too, whoever made them: only a lock keeps one in place.
    await assign(MOJ, mine, "13:00");
    expect(await sources()).toEqual([...before, { time_slot: "13:00", source: "manual" }]);
    expect(await apply([], await version())).toBe(true);
    expect(await sources()).toEqual(before);
    await assign(MOJ, mine, "13:00");
    await as(MOJ, `update "kvk-1886".appointments_schedule set is_locked = true where application_id = $1`, [mine]);
    expect(await apply([], await version())).toBe(true);
    expect(await sources()).toEqual([...before, { time_slot: "13:00", source: "manual" }]);
    await as(MOJ, `update "kvk-1886".appointments_schedule set is_locked = false where application_id = $1`, [mine]);
    expect(await apply([], await version())).toBe(true);
    expect(await sources()).toEqual(before);

    // Frozen days are never changed, and only managers can freeze.
    await as(ALICE, `update "kvk-1886".day_settings set auto_assign = false where day_number = 2`);
    expect((await db.query(`select 1 from "kvk-1886".day_settings where day_number = 2 and not auto_assign`)).rows).toHaveLength(0);
    await as(MOJ, `update "kvk-1886".day_settings set auto_assign = false where day_number = 2`);
    expect(await apply([], await version())).toBe(false);
    await as(MOJ, `update "kvk-1886".day_settings set auto_assign = true where day_number = 2`);
    await expect(as(ALICE, `select "kvk-1886".apply_auto_schedule(4, '[]'::jsonb, 'x')`)).rejects.toThrow(/permission denied/);
    await as(MOJ, `delete from "kvk-1886".prep_applications where user_id = $1 and day_number = 2`, [MOJ]);
  });

  it("protects locked appointments until unlocked", async () => {
    const alice = await appId(ALICE, 4, "02:00");
    const lock = (v: boolean) =>
      as(MOJ, `update "kvk-1886".appointments_schedule set is_locked = $1 where application_id = $2`, [v, alice]);
    await lock(true);
    await expect(as(MOJ, `delete from "kvk-1886".appointments_schedule where application_id = $1`, [alice])).rejects.toThrow(/locked/);
    await expect(assign(MOJ, alice, "09:00")).rejects.toThrow(/locked/);
    await expect(as(MOJ, `update "kvk-1886".prep_applications set status = 'rejected' where id = $1`, [alice])).rejects.toThrow(/locked/);
    await lock(false);
    await assign(MOJ, alice, "09:00"); // move (override)
    const { rows } = await db.query(`select time_slot from "kvk-1886".appointments_schedule where application_id = $1`, [alice]);
    expect(rows).toEqual([{ time_slot: "09:00" }]);
    expect(await statusOf(alice)).toBe("approved");
  });

  it("returns a replaced holder to pending", async () => {
    const alice = await appId(ALICE, 4, "02:00");
    const bob = await appId(BOB, 4, "02:00");
    await assign(MOJ, bob, "09:00", "Chief Minister", true);
    expect(await statusOf(alice)).toBe("pending");
    expect(await statusOf(bob)).toBe("approved");
  });

  it("removes the appointment when an application is rejected", async () => {
    const bob = await appId(BOB, 4, "02:00");
    await as(MOJ, `update "kvk-1886".prep_applications set status = 'rejected' where id = $1`, [bob]);
    const { rows } = await db.query(`select 1 from "kvk-1886".appointments_schedule where application_id = $1`, [bob]);
    expect(rows).toHaveLength(0);
    expect(await statusOf(bob)).toBe("rejected");
    await expect(assign(MOJ, bob, "02:00")).rejects.toThrow(/Restore/);
    expect((await submit(BOB, 4, "Chief Minister", ["02:00"], {})).rows[0].n).toBe(0);
  });
});

describe("power snapshots", () => {
  it("are closed to browsers, staff included", async () => {
    await expect(as(MOJ, `select * from "kvk-1886".power_snapshots`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select * from "kvk-1886".power_snapshots`)).rejects.toThrow(/permission denied/);
  });

  it("allow only one running pull", async () => {
    await db.query(`insert into "kvk-1886".power_snapshots default values`);
    await expect(db.query(`insert into "kvk-1886".power_snapshots default values`)).rejects.toThrow(/duplicate key/);
  });
});

describe("staff, admins and the audit log", () => {
  const remove = (uid: string, user: string) =>
    as<{ n: number }>(uid, `select "kvk-1886".delete_application($1, 2) as n`, [user]);
  const rows = async (user: string) =>
    (await db.query(`select 1 from "kvk-1886".prep_applications where user_id = $1 and day_number = 2`, [user])).rows.length;
  const logged = (uid: string) => as<{ action: string; actor_role: string }>(uid, `select * from "kvk-1886".audit_log order by id`);

  it("lets only staff delete an application, unless it is locked", async () => {
    await submit(ALICE, 2, "Chief Minister", ["05:00", "05:30"], {});
    await expect(remove(BOB, ALICE)).rejects.toThrow(/Only staff/);
    const id = await appId(ALICE, 2, "05:00");
    await assign(MOJ, id, "05:00");
    const lock = (value: boolean) =>
      as(MOJ, `update "kvk-1886".appointments_schedule set is_locked = $1 where application_id = $2`, [value, id]);
    await lock(true);
    await expect(remove(MOJ, ALICE)).rejects.toThrow(/locked/);
    expect(await rows(ALICE)).toBe(2);
    await lock(false);
    expect((await remove(MOJ, ALICE)).rows[0].n).toBe(2);
    expect(await rows(ALICE)).toBe(0);
  });

  it("shows the log to admins only, and nobody can change it", async () => {
    expect((await logged(MOJ)).rows).toHaveLength(0);
    expect((await logged(ALICE)).rows).toHaveLength(0);
    await db.query(`update "kvk-1886".profiles set role = 'admin' where id = $1`, [BOB]);
    const seen = (await logged(BOB)).rows;
    expect(seen.map((r) => r.action)).toEqual(expect.arrayContaining(["Assigned", "Locked", "Unlocked", "Deleted application"]));
    expect(seen.at(-1)).toMatchObject({ action: "Deleted application", actor_role: "staff" });
    await expect(as(BOB, `delete from "kvk-1886".audit_log`)).rejects.toThrow(/permission denied/);
    await expect(as(MOJ, `select "kvk-1886".write_audit('x', 'y')`)).rejects.toThrow(/permission denied/);
    await db.query(`update "kvk-1886".profiles set role = 'player' where id = $1`, [BOB]);
  });
});
