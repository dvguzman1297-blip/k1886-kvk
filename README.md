# Kingdom 1886 KvK Castle Appointment & Point Optimization System

Next.js 16 (App Router) · TypeScript · Supabase · Tailwind CSS 4 with shadcn-style components.

## Setup

1. **Database:** paste `supabase/schema.sql` into the Supabase SQL Editor and run it. It is safe to re-run, and
   re-running upgrades an older install of the player profiles.
2. **Expose the schema:** Project Settings → API → Exposed schemas → add `kvk-1886`. Without this every query fails.
3. **Auth:** turn on **Allow anonymous sign-ins** (players cannot submit without it) and enable the Email
   provider (staff only). Under Authentication → URL Configuration, set the Site URL and add
   `http://localhost:3000/auth/callback` (and your production equivalent) to the redirect URLs.
   Leave Supabase's CAPTCHA protection off: the app does not send CAPTCHA tokens yet.
4. **Environment:** copy `.env.example` to `.env.local` and fill in the project URL, anon key and
   service_role key. The service_role key bypasses all security: keep it server-side and out of Git.
5. **Run:** `npm install`, then `npm run dev`.
6. **Accounts:** register at `/login`, then in the SQL Editor make the account an admin or staff:

   ```sql
   insert into "kvk-1886".profiles (id, in_game_name, alliance_tag, tc_level, role)
   select id, 'Admin', '', 0, 'admin' from auth.users where email = 'you@example.com'
   on conflict (id) do update set role = excluded.role;
   ```

   **admin** can do everything. **staff** can use the Command Center, including deleting applications, but not
   Kingdom Power or the Audit Log. Any other account has no staff access.

## Temporary focus: Day 4 only

Only Day 4 can be applied for, scheduled or managed, and Gear and Charm materials are hidden. To reopen
everything, edit `lib/focus.ts`.

## Temporary: applications closed

Players cannot apply; only staff create appointments, with **Create appointment** in the Command Center. To reopen,
set `PUBLIC_APPLICATIONS` in `lib/focus.ts` to `true`. The database itself still accepts applications.

## Pages

| Path        | Who            | Purpose                                                        |
| ----------- | -------------- | -------------------------------------------------------------- |
| `/apply`    | anyone         | Player ID lookup, point calculator, slots, screenshot          |
| `/`         | anyone         | 48-slot UTC timetable per day, refreshes every 30 s            |
| `/power`    | admin          | Top 1000 players by power, average and median                  |
| `/audit`    | admin          | What staff and admins did                                      |
| `/admin`    | staff, admin   | Ranked applicants, assign / lock / override, Discord messages  |

## Rules

| Day  | Focus        | Titles                         |
| ---- | ------------ | ------------------------------ |
| 1    | Construction | Chief Minister                 |
| 2    | Research     | Chief Minister                 |
| 3    | Pet Training | none: untitled turns           |
| 4    | Training     | Chief Minister, Noble Advisor  |
| 5    | Power Boost  | none: untitled turns           |

- One holder per title per 30-minute window, and one title per player per window (enforced by the database).
- A player **may** hold several different windows on one day. The Command Center marks who already has one.
- Locked appointments must be unlocked before they can be moved, replaced, removed or rejected.
- Resubmitting replaces a player's *pending* slots for that day and title.

## Automatic assignment

Runs after every application (and after staff assign, reject, restore or unlock):

1. Players are seated by projected points, highest first; earlier submission breaks ties.
2. One slot per player per day, first at the times they chose, earliest first (`lib/autoAssign.ts`).
   A higher-ranked player may be moved to another of their times so more players fit.
3. Anyone left over is pushed later, from their first chosen time: slot by slot they take a free window or a
   lower scorer's, who is pushed on the same way (own free times first). Whoever is left at 23:30 waits.
4. Staff assignments, locked slots and slots that have already started never move.
   **Freeze schedule** stops all automatic changes for a day, including pushing.

The game has no connection for outside tools: the King still makes each appointment in game.

## Staff and admins

In the Command Center they see every applicant ranked per window, open a player's details and screenshot,
assign, replace, move, lock, unlock, remove, reject and restore, freeze or re-run automatic assignment,
and copy Discord messages. Roles are granted in the SQL Editor; there is no screen for it.

**Create appointment** seats anyone in Kingdom 1886 by Player ID, even someone who has not applied. It is a staff
assignment, so it never moves automatically. The player gets a request with no resources: to remove them
completely, use **Delete application** in the Players tab.

## What each day scores

| Day | Speedups (entered in days) | Items                         |
| --- | -------------------------- | ----------------------------- |
| 1   | General + Construction, plus Research if the player opts in | Truegold, Charm materials |
| 2   | General + Research | Truegold Dust, hero shards, Master Emblems and Manuscripts |
| 3   | none | Taming Marks, hero shards, Master Emblems and Manuscripts, Charm materials |
| 4   | General + Training | Troop level and train/promote; Mithril, Forgehammers and Charm materials (not ranked) |
| 5   | General + Construction, Research, Training | Truegold, Truegold Dust, Mithril, Forgehammers, Gear materials, Taming Marks |

On Day 4 all general speedups count as training. On other days players tick what their general speedups are for (construction, research, training). The amount is split evenly
between the ticked uses, and a day counts the shares of the types it takes.

Governor Charm materials (Charm Guide, Charm Design) and Gear materials (Satin, Gilded Threads, Artisan's Vision)
are shown to staff but add no points: the score they give depends on the level upgraded. Pet advancement is not collected.

Tempered Truegold is hidden until the kingdom unlocks it.

Gold, widgets and Roulette spins are not collected. To change the mapping, edit **both**
`lib/dayResources.ts` and `guard_application()` in the SQL.

To change title routing, edit **both** `lib/titles.ts` and `title_allowed()` in the SQL.
To change point values, edit **both** `lib/calculator.ts` and the `calculated_prep_points` column in the SQL
(for an existing table, drop and re-add that column). `npm test` fails if the two drift apart.

## Player ID lookup

Players enter their Player ID; name, alliance and TC level are fetched by `lib/playerLookup.ts`:
from [MightPulse](https://api.mightpulse.com/) when `MIGHTPULSE_API_KEY` is set (free tier: 60 requests per
minute, 5,000 per day), otherwise and as a backup from kingshot.net (ported from the transfer portal).
Neither provides troop tier or troop counts. Only Kingdom 1886 is accepted (`lib/player.ts`).
The server looks the ID up again on submit and is the only thing allowed to write player details.

Neither source is official and either can change without notice. While both are unreachable, players type their
details by hand and the Command Center marks them **ID not checked**.

## Icons

The images in `public/icons/` are Kingshot item artwork, owned by Century Games and copied from kingshot.net.
This project has no licence for them. Remove them if the owner asks; `components/resource-icon.tsx` maps
each item to its file.

## Security

- All database access is parameterized (Supabase client and typed SQL functions). The SQL builds no statements from text.
- Row-level security decides who reads and writes what. The browser holds only the anon key; the service_role key
  stays on the server.
- Security headers are set in `next.config.ts`. A new outside script, image host or API must be added to the policy there.
- Database errors are logged on the server and replaced with a general message (`lib/publicError.ts`).

## Limits

- A Player ID is not proof of identity: anyone who knows it can apply as that player.
- The timetable popup shows Player IDs to signed-in R4/R5 only.
- Applications are tied to the browser. The same Player ID from a second device is a second entry, flagged in
  the Command Center; the old one cannot be edited (the MOJ can reject it).
- Entering a different Player ID in the same browser creates a new player. Supabase rate-limits anonymous
  sign-ins per IP address.
- Resource counts are self-reported. The screenshot is for manual checking.
- Discord messages use plain `@InGameName`, which does not notify anyone. Real pings would need each
  player's Discord user ID.

## Tests

`npm test` runs the logic tests and applies `schema.sql` to an in-process Postgres (PGlite) to check RLS and
scheduling rules. Supabase's `auth` and `storage` schemas are stubbed there.

## Upgrade plan (Day 1)

The player pane shows what the declared TrueGold and speedups could build (Town Center TG1 to TG5).

- Costs live in `lib/upgradePlan.ts`, copied from https://kingshotbattlemaster.com/buildings/ on 2026-11-28. The site's footer says "MIT License"; it does not say whether that covers the figures.
- Times are base times; the viewer enters construction speed and Double Time.
- It upgrades buildings in turn, never past the Town Center, and does not check prerequisites.
- Not included: War Academy research (Day 2), troop training (Day 4), levels above TG5.

## Event guide and countdown

`/` is the event guide, `/schedule` the timetable (with who holds a title right now) and `/points` the point system. For each new KvK, edit `PREP_START` and `BATTLE_START` in `lib/event.ts`.
The logo is `public/logo.png`, with `app/icon.png` and `app/apple-icon.png` as browser icons.

## Scoring

- The daily guide and point table come from `lib/scoring.ts`; ranking uses `lib/calculator.ts`.
- Day 1 ranks construction and general speedups and Truegold. Day 2 ranks research and general speedups and Truegold Dust.
- Day 4 ranks by training and general speedups multiplied by troop level (the level trained or promoted to).
  Mithril, Forgehammers and Charm materials are shown to staff only.

## Kingdom Power

`/power` (admins only) shows the top 1000 players by personal power. Pick one or more alliances to get their
average, median, top 100 average and total.
Admins update it with **Refresh power rankings** (about 3 minutes and 80 MightPulse requests, once
every 6 hours). It needs `MIGHTPULSE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and the `power_snapshots` table (re-run
`supabase/schema.sql`), and a host that allows 300 s functions. Until the first refresh the page shows
`data/power-snapshot.json`, which `npm run power` rewrites.

Every refresh is kept, with kills, Town Center level and a scrambled account id, for comparing activity later. The id
is keyed with the service_role key: changing that key breaks matching with older refreshes.


## Discord

With `DISCORD_WEBHOOK_URL` set (server only):

- every new, moved or lost slot is posted automatically, grouped per change; messages ping nobody;
- staff can also **Post to Discord** the whole day from the Command Center;
- `DISCORD_AUTO_POST=off` turns the automatic posts off.

A copy of the site running on your computer posts to the same channel. Add the variable wherever the site is hosted.
Changes are queued per server process; a host running several at once could occasionally repeat a line.
