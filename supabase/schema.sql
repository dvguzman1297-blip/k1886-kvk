-- Kingdom 1886 KvK Castle Appointment & Point Optimization System
-- Run in the Supabase SQL Editor. Safe to re-run.
--
-- AFTER RUNNING:
--   1. Project Settings > API > Exposed schemas: add  kvk-1886
--   2. Authentication > Sign In / Providers: turn on "Allow anonymous sign-ins".
--      Players apply without an account; they use the 'authenticated' role.
--   3. Register as staff, then promote yourself (bottom of this file).

create schema if not exists "kvk-1886";

grant usage on schema "kvk-1886" to anon, authenticated, service_role;

---------------------------------------------------------------------------
-- Title rules. Mirrors lib/titles.ts (tests/schema.test.ts checks parity).
-- Days 1 and 2 have one title and Day 4 two. Days 3 and 5 grant none: their windows are 'Turn'.
---------------------------------------------------------------------------
create or replace function "kvk-1886".title_allowed(p_day integer, p_title text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_day in (1, 2) then p_title = 'Chief Minister'
    when p_day = 4 then p_title in ('Chief Minister', 'Noble Advisor')
    when p_day in (3, 5) then p_title = 'Turn'
    else false
  end
$$;

---------------------------------------------------------------------------
-- Tables
---------------------------------------------------------------------------
create table if not exists "kvk-1886".profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  in_game_name  text not null check (char_length(btrim(in_game_name)) between 1 and 40),
  alliance_tag  text not null default '',
  tc_level      integer not null,
  role          text not null default 'player' check (role in ('player', 'staff', 'admin')),
  created_at    timestamptz not null default now()
);

-- Two account types: staff and admin ('player' has no staff access). Upgrades the old moj and king roles.
alter table "kvk-1886".profiles drop constraint if exists profiles_role_check;
update "kvk-1886".profiles set role = 'staff' where role in ('moj', 'king');
alter table "kvk-1886".profiles
  add constraint profiles_role_check check (role in ('player', 'staff', 'admin'));

-- Player details come from the Player ID lookup. Written this way so re-running upgrades older installs.
alter table "kvk-1886".profiles
  add column if not exists player_id text,
  add column if not exists tc_label  text,
  add column if not exists verified  boolean not null default false;

alter table "kvk-1886".profiles
  drop constraint if exists profiles_alliance_tag_check,
  drop constraint if exists profiles_tc_level_check,
  drop constraint if exists profiles_player_id_check,
  drop constraint if exists profiles_tc_label_check;
alter table "kvk-1886".profiles
  add constraint profiles_alliance_tag_check check (char_length(alliance_tag) <= 10),
  add constraint profiles_tc_level_check check (tc_level between 0 and 200),
  add constraint profiles_player_id_check check (player_id ~ '^[0-9]{3,20}$'),
  add constraint profiles_tc_label_check check (char_length(tc_label) <= 20);

create table if not exists "kvk-1886".prep_applications (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references "kvk-1886".profiles (id) on delete cascade,
  day_number              integer not null check (day_number between 1 and 5),
  time_slot               text not null check (time_slot ~ '^([01][0-9]|2[0-3]):(00|30)$'),
  requested_title         text not null check (requested_title in ('Chief Minister', 'Noble Advisor', 'Turn')),
  speedups_mins           bigint not null default 0 check (speedups_mins between 0 and 1000000000),
  truegold_count          bigint not null default 0 check (truegold_count between 0 and 1000000000),
  truegold_dust_count     bigint not null default 0 check (truegold_dust_count between 0 and 1000000000),
  tempered_truegold_count bigint not null default 0 check (tempered_truegold_count between 0 and 1000000000),
  mithril_count           bigint not null default 0 check (mithril_count between 0 and 1000000000),
  forgehammers_count      bigint not null default 0 check (forgehammers_count between 0 and 1000000000),
  widgets_count           bigint not null default 0 check (widgets_count between 0 and 1000000000),
  common_taming_marks     bigint not null default 0 check (common_taming_marks between 0 and 1000000000),
  advanced_taming_marks   bigint not null default 0 check (advanced_taming_marks between 0 and 1000000000),
  rare_hero_shards        bigint not null default 0 check (rare_hero_shards between 0 and 1000000000),
  epic_hero_shards        bigint not null default 0 check (epic_hero_shards between 0 and 1000000000),
  mythic_hero_shards      bigint not null default 0 check (mythic_hero_shards between 0 and 1000000000),
  roulette_spins          bigint not null default 0 check (roulette_spins between 0 and 1000000000),
  verification_image_url  text,  -- object path inside the private storage bucket
  status                  text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at              timestamptz not null default now(),
  constraint prep_title_for_day check ("kvk-1886".title_allowed(day_number, requested_title)),
  constraint prep_one_per_slot unique (user_id, day_number, time_slot, requested_title)
);

-- speedups_mins is the total; this is the part that is the day's own type (the rest is general).
alter table "kvk-1886".prep_applications
  add column if not exists day_speedups_mins bigint not null default 0;
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_day_speedups_check;
alter table "kvk-1886".prep_applications
  add constraint prep_day_speedups_check check (day_speedups_mins between 0 and speedups_mins);

-- General speedups as declared; speedups_mins counts only this day's share of them.
alter table "kvk-1886".prep_applications
  add column if not exists general_speedups_mins bigint not null default 0,
  add column if not exists general_speedups_uses text[] not null default '{}';
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_general_speedups_check,
  drop constraint if exists prep_general_uses_check;
alter table "kvk-1886".prep_applications
  add constraint prep_general_speedups_check check (general_speedups_mins between 0 and 1000000000),
  add constraint prep_general_uses_check check (general_speedups_uses <@ array['construction', 'research', 'training']);

-- Masters items, and (Day 1 only) the part of speedups_mins that goes to research.
alter table "kvk-1886".prep_applications
  add column if not exists master_emblems_count     bigint not null default 0,
  add column if not exists master_manuscripts_count bigint not null default 0,
  add column if not exists research_speedups_mins   bigint not null default 0;
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_masters_check,
  drop constraint if exists prep_research_speedups_check;
alter table "kvk-1886".prep_applications
  add constraint prep_masters_check check (
    master_emblems_count between 0 and 1000000000 and master_manuscripts_count between 0 and 1000000000),
  add constraint prep_research_speedups_check check (research_speedups_mins between 0 and speedups_mins);

-- Governor Charm and Gear materials. Shown to staff, not part of the score.
alter table "kvk-1886".prep_applications
  add column if not exists charm_guides_count     bigint not null default 0,
  add column if not exists charm_designs_count    bigint not null default 0,
  add column if not exists satin_count            bigint not null default 0,
  add column if not exists gilded_threads_count   bigint not null default 0,
  add column if not exists artisans_visions_count bigint not null default 0;
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_materials_check;
alter table "kvk-1886".prep_applications
  add constraint prep_materials_check check (
    least(charm_guides_count, charm_designs_count, satin_count, gilded_threads_count, artisans_visions_count) >= 0
    and greatest(charm_guides_count, charm_designs_count, satin_count, gilded_threads_count, artisans_visions_count) <= 1000000000);

-- Day 4: the troop level trained or promoted to (0 elsewhere), and how.
alter table "kvk-1886".prep_applications
  add column if not exists troop_level integer not null default 0,
  add column if not exists troop_mode  text;
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_troop_level_check,
  drop constraint if exists prep_troop_mode_check;
alter table "kvk-1886".prep_applications
  add constraint prep_troop_level_check check (troop_level between 0 and 11),
  add constraint prep_troop_mode_check check (troop_mode in ('train', 'promote', 'both'));

-- Generated by the database so a client cannot forge its own ranking.
-- Multipliers mirror lib/calculator.ts. Dropped and re-added so that re-running picks up new items.
alter table "kvk-1886".prep_applications drop column if exists calculated_prep_points;
alter table "kvk-1886".prep_applications
  add column calculated_prep_points bigint generated always as (
    -- Day 4 awards the training title, so only speedups score (troop level ranks above them).
    case when day_number = 4 then speedups_mins * 30 else
      speedups_mins            * 30
    + truegold_count           * 2000
    + truegold_dust_count      * 1000
    + tempered_truegold_count  * 30000
    + mithril_count            * 40000
    + forgehammers_count       * 4000
    + widgets_count            * 8000
    + common_taming_marks      * 1150
    + advanced_taming_marks    * 15000
    + rare_hero_shards         * 350
    + epic_hero_shards         * 1220
    + mythic_hero_shards       * 3040
    + roulette_spins           * 8000
    + master_emblems_count     * 6000
    + master_manuscripts_count * 60
    end
  ) stored;

-- Days 3 and 5 use the untitled 'Turn'. Removes anything an earlier version stored for those days
-- without it (an entry with no time, or one under a minister title).
alter table "kvk-1886".prep_applications
  drop constraint if exists prep_title_for_day,
  drop constraint if exists prep_applications_requested_title_check;
do $$
begin
  if to_regclass('"kvk-1886".appointments_schedule') is not null then
    update "kvk-1886".appointments_schedule set is_locked = false
     where day_number in (3, 5) and assigned_title <> 'Turn' and is_locked;
    delete from "kvk-1886".appointments_schedule where day_number in (3, 5) and assigned_title <> 'Turn';
  end if;
end
$$;
delete from "kvk-1886".prep_applications where day_number in (3, 5) and requested_title is distinct from 'Turn';
drop index if exists "kvk-1886".prep_one_declaration;
alter table "kvk-1886".prep_applications
  alter column time_slot set not null,
  alter column requested_title set not null,
  add constraint prep_applications_requested_title_check check (requested_title in ('Chief Minister', 'Noble Advisor', 'Turn')),
  add constraint prep_title_for_day check ("kvk-1886".title_allowed(day_number, requested_title));

create index if not exists prep_applications_day_slot_idx
  on "kvk-1886".prep_applications (day_number, time_slot);

create table if not exists "kvk-1886".appointments_schedule (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references "kvk-1886".prep_applications (id) on delete cascade,
  user_id         uuid not null,  -- copied from the application by trigger
  day_number      integer not null check (day_number between 1 and 5),
  time_slot       text not null check (time_slot ~ '^([01][0-9]|2[0-3]):(00|30)$'),
  assigned_title  text not null,
  assigned_by     uuid references "kvk-1886".profiles (id) on delete set null,
  is_locked       boolean not null default false,
  created_at      timestamptz not null default now(),
  constraint appt_title_for_day check ("kvk-1886".title_allowed(day_number, assigned_title)),
  -- Conflict prevention: one holder per title per 30-minute window.
  constraint appt_one_holder_per_window unique (day_number, time_slot, assigned_title),
  -- A player can hold only one title at a time.
  constraint appt_one_title_per_player unique (day_number, time_slot, user_id),
  constraint appt_one_per_application unique (application_id)
);

-- 'auto' rows are re-planned by the website; 'manual' rows are staff decisions and stay put.
alter table "kvk-1886".appointments_schedule
  add column if not exists source text not null default 'manual';
alter table "kvk-1886".appointments_schedule
  drop constraint if exists appt_source_check;
alter table "kvk-1886".appointments_schedule
  add constraint appt_source_check check (source in ('auto', 'manual'));

-- Automatic assignment is OFF until staff switch it on or press "Run", so early applicants cannot
-- take windows that higher scorers (who may apply later) need.
create table if not exists "kvk-1886".day_settings (
  day_number  integer primary key check (day_number between 1 and 5),
  auto_assign boolean not null default false
);
-- Existing databases: new rows start off. Rows already there keep whatever staff chose.
alter table "kvk-1886".day_settings alter column auto_assign set default false;
insert into "kvk-1886".day_settings (day_number)
  select generate_series(1, 5)
  on conflict do nothing;

-- Kingdom Power pulls. Kept as history so later snapshots can be compared for activity.
-- Server only (service_role): no grants and no policies for anyone else.
create table if not exists "kvk-1886".power_snapshots (
  id          uuid primary key default gen_random_uuid(),
  status      text not null default 'running' check (status in ('running', 'done', 'failed')),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  data        jsonb
);
-- Only one pull at a time.
create unique index if not exists power_snapshots_one_running
  on "kvk-1886".power_snapshots (status) where status = 'running';

-- What staff and admins did, written by triggers and the server. Only admins can read it; nobody can edit it.
create table if not exists "kvk-1886".audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,
  actor      text not null,
  actor_role text not null,
  action     text not null,
  details    text not null default ''
);

---------------------------------------------------------------------------
-- Role helpers (security definer avoids recursive RLS on profiles)
---------------------------------------------------------------------------
create or replace function "kvk-1886".current_role_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from "kvk-1886".profiles p where p.id = auth.uid()
$$;

create or replace function "kvk-1886".is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce("kvk-1886".current_role_name() in ('staff', 'admin'), false)
$$;

create or replace function "kvk-1886".is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce("kvk-1886".current_role_name() = 'admin', false)
$$;

---------------------------------------------------------------------------
-- Triggers
---------------------------------------------------------------------------

-- Only an admin may grant roles. SQL Editor and service_role are unrestricted.
create or replace function "kvk-1886".guard_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and coalesce("kvk-1886".current_role_name(), 'player') <> 'admin' then
    if tg_op = 'INSERT' and new.role <> 'player' then
      raise exception 'You cannot assign yourself a role';
    elsif tg_op = 'UPDATE' and new.role is distinct from old.role then
      raise exception 'Only an admin can change roles';
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists profiles_guard_role on "kvk-1886".profiles;
create trigger profiles_guard_role
  before insert or update on "kvk-1886".profiles
  for each row execute function "kvk-1886".guard_profile_role();

-- A screenshot path must sit in the applicant's own storage folder, and only the
-- resources that score on that day are kept (mirrors lib/dayResources.ts).
create or replace function "kvk-1886".guard_application()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Ties are broken by submission time, so the client does not get to choose it.
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;

  if new.verification_image_url is not null
     and (not starts_with(new.verification_image_url, new.user_id::text || '/')
          or position('..' in new.verification_image_url) > 0) then
    raise exception 'Verification image must be in your own folder';
  end if;

  if new.day_number not in (1, 5) then
    new.truegold_count := 0;
  end if;
  -- Hidden until the kingdom unlocks Tempered Truegold (mirrors lib/dayResources.ts).
  new.tempered_truegold_count := 0;
  if new.day_number not in (2, 5) then
    new.truegold_dust_count := 0;
  end if;
  if new.day_number not in (3, 5) then
    new.common_taming_marks := 0;
    new.advanced_taming_marks := 0;
  end if;
  if new.day_number not in (2, 3) then
    new.master_emblems_count := 0;
    new.master_manuscripts_count := 0;
  end if;
  -- Speedups score nothing on Day 3.
  if new.day_number = 3 then
    new.speedups_mins := 0;
    new.day_speedups_mins := 0;
  end if;
  if new.day_number <> 1 then
    new.research_speedups_mins := 0;
  end if;
  if new.day_number not in (4, 5) then
    new.mithril_count := 0;
    new.forgehammers_count := 0;
  end if;
  if new.day_number not in (2, 3) then
    new.rare_hero_shards := 0;
    new.epic_hero_shards := 0;
    new.mythic_hero_shards := 0;
  end if;
  if new.day_number <> 5 then
    new.satin_count := 0;
    new.gilded_threads_count := 0;
    new.artisans_visions_count := 0;
  end if;
  if new.day_number not in (1, 3, 4) then
    new.charm_guides_count := 0;
    new.charm_designs_count := 0;
  end if;
  if new.day_number <> 4 then
    new.troop_level := 0;
    new.troop_mode := null;
  end if;
  -- Widgets and Roulette spins are not collected.
  new.widgets_count := 0;
  new.roulette_spins := 0;
  return new;
end
$$;

drop trigger if exists prep_applications_guard on "kvk-1886".prep_applications;
create trigger prep_applications_guard
  before insert or update on "kvk-1886".prep_applications
  for each row execute function "kvk-1886".guard_application();

-- Locked appointments cannot be edited or removed until unlocked.
-- Also keeps user_id / day_number consistent with the application.
create or replace function "kvk-1886".guard_appointment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  app record;
begin
  if tg_op = 'DELETE' then
    if old.is_locked then
      raise exception 'Appointment at % UTC is locked. Unlock it first.', old.time_slot;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.is_locked and
     (new.application_id, new.day_number, new.time_slot, new.assigned_title)
       is distinct from (old.application_id, old.day_number, old.time_slot, old.assigned_title) then
    raise exception 'Appointment at % UTC is locked. Unlock it first.', old.time_slot;
  end if;

  select a.user_id, a.day_number, a.status into app
    from "kvk-1886".prep_applications a
   where a.id = new.application_id;

  if not found then
    raise exception 'Application not found';
  end if;
  if app.day_number <> new.day_number then
    raise exception 'Application is for day %, not day %', app.day_number, new.day_number;
  end if;
  if tg_op = 'INSERT' and app.status = 'rejected' then
    raise exception 'Restore the rejected application before assigning it';
  end if;

  new.user_id := app.user_id;

  -- The same Player ID on two devices must not get two titles in one window.
  if exists (
    select 1
      from "kvk-1886".appointments_schedule s
      join "kvk-1886".profiles other on other.id = s.user_id
      join "kvk-1886".profiles me on me.id = new.user_id
     where s.day_number = new.day_number and s.time_slot = new.time_slot
       and s.id <> new.id and s.user_id <> new.user_id
       and other.player_id = me.player_id
  ) then
    raise exception 'This Player ID already holds a title at % UTC', new.time_slot;
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.assigned_by := auth.uid();
  end if;
  return new;
end
$$;

drop trigger if exists appointments_guard on "kvk-1886".appointments_schedule;
create trigger appointments_guard
  before insert or update or delete on "kvk-1886".appointments_schedule
  for each row execute function "kvk-1886".guard_appointment();

-- Assignment => application approved. Removal => back to pending.
create or replace function "kvk-1886".sync_application_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    update "kvk-1886".prep_applications set status = 'pending'
     where id = old.application_id and status = 'approved';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update "kvk-1886".prep_applications set status = 'approved'
     where id = new.application_id and status <> 'approved';
  end if;
  return null;
end
$$;

drop trigger if exists appointments_sync_status on "kvk-1886".appointments_schedule;
create trigger appointments_sync_status
  after insert or delete or update of application_id on "kvk-1886".appointments_schedule
  for each row execute function "kvk-1886".sync_application_status();

-- Moving an application away from 'approved' removes its appointment.
create or replace function "kvk-1886".drop_unapproved_appointment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from "kvk-1886".appointments_schedule where application_id = new.id;
  return null;
end
$$;

drop trigger if exists prep_applications_unapprove on "kvk-1886".prep_applications;
create trigger prep_applications_unapprove
  after update of status on "kvk-1886".prep_applications
  for each row
  when (old.status = 'approved' and new.status <> 'approved')
  execute function "kvk-1886".drop_unapproved_appointment();

---------------------------------------------------------------------------
-- RPCs
---------------------------------------------------------------------------

-- Atomically replace the caller's pending slot choices for one day + title.
-- Slots already approved or rejected are left untouched. Returns rows written.
create or replace function "kvk-1886".submit_application(
  p_day       integer,
  p_title     text,
  p_slots     text[],
  p_resources jsonb,
  p_image     text default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_image text := p_image;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Sign in first';
  end if;
  if coalesce(cardinality(p_slots), 0) not between 1 and 48 then
    raise exception 'Select between 1 and 48 time slots';
  end if;

  -- Keep the previous screenshot when no new one is uploaded.
  if v_image is null then
    select a.verification_image_url into v_image
      from "kvk-1886".prep_applications a
     where a.user_id = v_uid and a.day_number = p_day and a.requested_title = p_title
       and a.verification_image_url is not null
     order by a.created_at desc
     limit 1;
  end if;

  delete from "kvk-1886".prep_applications
   where user_id = v_uid and day_number = p_day and requested_title = p_title and status = 'pending';

  insert into "kvk-1886".prep_applications (
    user_id, day_number, time_slot, requested_title, verification_image_url,
    speedups_mins, truegold_count, truegold_dust_count, tempered_truegold_count,
    mithril_count, forgehammers_count, widgets_count, common_taming_marks,
    advanced_taming_marks, rare_hero_shards, epic_hero_shards, mythic_hero_shards,
    roulette_spins, day_speedups_mins, general_speedups_mins, general_speedups_uses,
    master_emblems_count, master_manuscripts_count, research_speedups_mins,
    charm_guides_count, charm_designs_count, satin_count, gilded_threads_count, artisans_visions_count,
    troop_level, troop_mode
  )
  select
    v_uid, p_day, s.slot, p_title, v_image,
    coalesce((p_resources->>'speedups_mins')::bigint, 0),
    coalesce((p_resources->>'truegold_count')::bigint, 0),
    coalesce((p_resources->>'truegold_dust_count')::bigint, 0),
    coalesce((p_resources->>'tempered_truegold_count')::bigint, 0),
    coalesce((p_resources->>'mithril_count')::bigint, 0),
    coalesce((p_resources->>'forgehammers_count')::bigint, 0),
    coalesce((p_resources->>'widgets_count')::bigint, 0),
    coalesce((p_resources->>'common_taming_marks')::bigint, 0),
    coalesce((p_resources->>'advanced_taming_marks')::bigint, 0),
    coalesce((p_resources->>'rare_hero_shards')::bigint, 0),
    coalesce((p_resources->>'epic_hero_shards')::bigint, 0),
    coalesce((p_resources->>'mythic_hero_shards')::bigint, 0),
    coalesce((p_resources->>'roulette_spins')::bigint, 0),
    coalesce((p_resources->>'day_speedups_mins')::bigint, 0),
    coalesce((p_resources->>'general_speedups_mins')::bigint, 0),
    array(select jsonb_array_elements_text(p_resources->'general_speedups_uses')),
    coalesce((p_resources->>'master_emblems_count')::bigint, 0),
    coalesce((p_resources->>'master_manuscripts_count')::bigint, 0),
    coalesce((p_resources->>'research_speedups_mins')::bigint, 0),
    coalesce((p_resources->>'charm_guides_count')::bigint, 0),
    coalesce((p_resources->>'charm_designs_count')::bigint, 0),
    coalesce((p_resources->>'satin_count')::bigint, 0),
    coalesce((p_resources->>'gilded_threads_count')::bigint, 0),
    coalesce((p_resources->>'artisans_visions_count')::bigint, 0),
    coalesce((p_resources->>'troop_level')::integer, 0),
    p_resources->>'troop_mode'
  from (select distinct unnest(p_slots) as slot) s
  on conflict on constraint prep_one_per_slot do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- Assign (or move) an application into a window. p_replace removes the holder.
create or replace function "kvk-1886".assign_appointment(
  p_application uuid,
  p_slot        text,
  p_title       text,
  p_replace     boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day integer;
  v_id  uuid;
begin
  if not "kvk-1886".is_manager() then
    raise exception 'Only staff can assign appointments';
  end if;

  select a.day_number into v_day
    from "kvk-1886".prep_applications a
   where a.id = p_application
     for update;
  if not found then
    raise exception 'Application not found';
  end if;

  if exists (
    select 1 from "kvk-1886".appointments_schedule s
     where s.day_number = v_day and s.time_slot = p_slot and s.assigned_title = p_title
       and s.application_id <> p_application
  ) then
    if not p_replace then
      raise exception '% at % UTC is already assigned', p_title, p_slot;
    end if;
    delete from "kvk-1886".appointments_schedule
     where day_number = v_day and time_slot = p_slot and assigned_title = p_title;
  end if;

  delete from "kvk-1886".appointments_schedule where application_id = p_application;

  insert into "kvk-1886".appointments_schedule
    (application_id, user_id, day_number, time_slot, assigned_title, assigned_by)
  select a.id, a.user_id, v_day, p_slot, p_title, auth.uid()
    from "kvk-1886".prep_applications a
   where a.id = p_application
  returning id into v_id;

  return v_id;
end
$$;

-- The only public window into applications/profiles: assigned rows only,
-- no user ids, no Player IDs and no screenshots.
-- Dropped first because re-running may change the returned columns.
drop function if exists "kvk-1886".get_public_schedule();
create function "kvk-1886".get_public_schedule()
returns table (
  appointment_id          uuid,
  day_number              integer,
  time_slot               text,
  assigned_title          text,
  is_locked               boolean,
  player_key              bigint,
  in_game_name            text,
  alliance_tag            text,
  tc_level                integer,
  tc_label                text,
  speedups_mins           bigint,
  truegold_count          bigint,
  truegold_dust_count     bigint,
  tempered_truegold_count bigint,
  mithril_count           bigint,
  forgehammers_count      bigint,
  widgets_count           bigint,
  common_taming_marks     bigint,
  advanced_taming_marks   bigint,
  rare_hero_shards        bigint,
  epic_hero_shards        bigint,
  mythic_hero_shards      bigint,
  roulette_spins          bigint,
  calculated_prep_points  bigint,
  master_emblems_count     bigint,
  master_manuscripts_count bigint,
  research_speedups_mins   bigint,
  charm_guides_count       bigint,
  charm_designs_count      bigint,
  satin_count              bigint,
  gilded_threads_count     bigint,
  artisans_visions_count   bigint,
  troop_level              integer,
  troop_mode               text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id, s.day_number, s.time_slot, s.assigned_title, s.is_locked,
    dense_rank() over (order by coalesce(p.player_id, p.id::text)),
    p.in_game_name, p.alliance_tag, p.tc_level, p.tc_label,
    a.speedups_mins, a.truegold_count, a.truegold_dust_count, a.tempered_truegold_count,
    a.mithril_count, a.forgehammers_count, a.widgets_count, a.common_taming_marks,
    a.advanced_taming_marks, a.rare_hero_shards, a.epic_hero_shards, a.mythic_hero_shards,
    a.roulette_spins, a.calculated_prep_points,
    a.master_emblems_count, a.master_manuscripts_count, a.research_speedups_mins,
    a.charm_guides_count, a.charm_designs_count, a.satin_count, a.gilded_threads_count, a.artisans_visions_count,
    a.troop_level, a.troop_mode
  from "kvk-1886".appointments_schedule s
  join "kvk-1886".prep_applications a on a.id = s.application_id and a.status = 'approved'
  join "kvk-1886".profiles p on p.id = a.user_id
  order by s.day_number, s.time_slot, s.assigned_title
$$;

-- Player IDs of seated players, for R4/R5 only: anyone who knows an ID can apply under it.
create or replace function "kvk-1886".get_schedule_player_ids()
returns table (appointment_id uuid, player_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, p.player_id
    from "kvk-1886".appointments_schedule s
    join "kvk-1886".profiles p on p.id = s.user_id
   where "kvk-1886".is_manager()
$$;

-- A head count only: players who applied for a day but hold no slot in it.
create or replace function "kvk-1886".get_public_waiting()
returns table (day_number integer, players bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select a.day_number, count(distinct coalesce(p.player_id, p.id::text))
    from "kvk-1886".prep_applications a
    join "kvk-1886".profiles p on p.id = a.user_id
   where a.status = 'pending'
     and not exists (
       select 1
         from "kvk-1886".appointments_schedule s
         join "kvk-1886".profiles o on o.id = s.user_id
        where s.day_number = a.day_number
          and coalesce(o.player_id, o.id::text) = coalesce(p.player_id, p.id::text)
     )
   group by a.day_number
$$;

-- Fingerprint of everything a plan depends on.
create or replace function "kvk-1886".schedule_version(p_day integer)
returns text
language sql
stable
set search_path = ''
as $$
  select md5(
    coalesce((select string_agg(a.id::text, ',' order by a.id)
                from "kvk-1886".prep_applications a
               where a.day_number = p_day and a.status <> 'rejected'), '')
    || '|' ||
    coalesce((select string_agg(s.id::text || s.time_slot || s.assigned_title, ',' order by s.id)
                from "kvk-1886".appointments_schedule s
               where s.day_number = p_day and (s.is_locked or s.source = 'manual')), '')
    || '|' ||
    coalesce((select d.auto_assign::text from "kvk-1886".day_settings d where d.day_number = p_day), 'false')
  )
$$;

-- Atomically replaces ALL of a day's unlocked appointments (whoever made them) with a new plan.
-- Only a 🔒 lock keeps an appointment where it is.
-- Returns false, changing nothing, if the inputs changed since the plan was made, or if automatic
-- assignment is off and staff have not asked for a one-off run (p_force).
drop function if exists "kvk-1886".apply_auto_schedule(integer, jsonb, text);
create or replace function "kvk-1886".apply_auto_schedule(p_day integer, p_plan jsonb, p_version text, p_force boolean default false)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('kvk-1886 schedule'), p_day);
  if "kvk-1886".schedule_version(p_day) <> p_version
     or (not p_force and not coalesce((select d.auto_assign from "kvk-1886".day_settings d where d.day_number = p_day), false)) then
    return false;
  end if;

  delete from "kvk-1886".appointments_schedule
   where day_number = p_day and not is_locked;

  insert into "kvk-1886".appointments_schedule
    (application_id, user_id, day_number, time_slot, assigned_title, source)
  select a.id, a.user_id, p_day, x.time_slot, x.assigned_title, 'auto'
    from jsonb_to_recordset(p_plan) as x(application_id uuid, time_slot text, assigned_title text)
    join "kvk-1886".prep_applications a on a.id = x.application_id and a.day_number = p_day;

  return true;
end
$$;

---------------------------------------------------------------------------
-- Audit log and deleting applications
---------------------------------------------------------------------------

-- Records an action by the signed-in staff member. Does nothing for players, the server or the SQL Editor.
create or replace function "kvk-1886".write_audit(p_action text, p_details text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into "kvk-1886".audit_log (actor_id, actor, actor_role, action, details)
  select p.id, coalesce(u.email, p.in_game_name), p.role, p_action, coalesce(p_details, '')
    from "kvk-1886".profiles p
    join auth.users u on u.id = p.id
   where p.id = auth.uid() and p.role in ('staff', 'admin')
$$;

create or replace function "kvk-1886".player_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.in_game_name from "kvk-1886".profiles p where p.id = p_user), 'Unknown player')
$$;

create or replace function "kvk-1886".audit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;

  if tg_table_name = 'appointments_schedule' then
    perform "kvk-1886".write_audit(
      case
        when tg_op = 'INSERT' then 'Assigned'
        when tg_op = 'DELETE' then 'Removed appointment'
        when r.is_locked then 'Locked'
        else 'Unlocked'
      end,
      format('%s · Day %s · %s %s UTC', "kvk-1886".player_name(r.user_id), r.day_number, r.assigned_title, r.time_slot));
  elsif tg_table_name = 'prep_applications' then
    perform "kvk-1886".write_audit(
      case when r.status = 'rejected' then 'Rejected request' else 'Restored request' end,
      format('%s · Day %s · %s %s UTC', "kvk-1886".player_name(r.user_id), r.day_number, r.requested_title, r.time_slot));
  elsif tg_table_name = 'day_settings' then
    perform "kvk-1886".write_audit(
      case when r.auto_assign then 'Resumed automatic assignment' else 'Froze schedule' end,
      format('Day %s', r.day_number));
  else
    perform "kvk-1886".write_audit('Changed role', format('%s is now %s', r.in_game_name, r.role));
  end if;
  return null;
end
$$;

drop trigger if exists appointments_audit on "kvk-1886".appointments_schedule;
create trigger appointments_audit
  after insert or delete on "kvk-1886".appointments_schedule
  for each row execute function "kvk-1886".audit_change();

drop trigger if exists appointments_lock_audit on "kvk-1886".appointments_schedule;
create trigger appointments_lock_audit
  after update on "kvk-1886".appointments_schedule
  for each row when (old.is_locked is distinct from new.is_locked)
  execute function "kvk-1886".audit_change();

drop trigger if exists prep_applications_audit on "kvk-1886".prep_applications;
create trigger prep_applications_audit
  after update of status on "kvk-1886".prep_applications
  for each row when (old.status is distinct from new.status and 'rejected' in (old.status, new.status))
  execute function "kvk-1886".audit_change();

drop trigger if exists day_settings_audit on "kvk-1886".day_settings;
create trigger day_settings_audit
  after update on "kvk-1886".day_settings
  for each row when (old.auto_assign is distinct from new.auto_assign)
  execute function "kvk-1886".audit_change();

drop trigger if exists profiles_audit on "kvk-1886".profiles;
create trigger profiles_audit
  after update on "kvk-1886".profiles
  for each row when (old.role is distinct from new.role)
  execute function "kvk-1886".audit_change();

-- Staff delete a player's whole application for one day. The only way to delete someone else's rows,
-- so it is always logged. A locked appointment stops it: unlock first. Returns rows deleted.
create or replace function "kvk-1886".delete_application(p_user uuid, p_day integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not "kvk-1886".is_manager() then
    raise exception 'Only staff can delete applications';
  end if;

  delete from "kvk-1886".prep_applications where user_id = p_user and day_number = p_day;
  get diagnostics v_count = row_count;

  if v_count > 0 then
    perform "kvk-1886".write_audit(
      'Deleted application',
      format('%s · Day %s · %s requested time(s)', "kvk-1886".player_name(p_user), p_day, v_count));
  end if;
  return v_count;
end
$$;

---------------------------------------------------------------------------
-- Privileges
---------------------------------------------------------------------------
revoke all on all tables in schema "kvk-1886" from anon, authenticated;
revoke execute on all functions in schema "kvk-1886" from public, anon, authenticated;

-- Visitors get the timetable from get_public_schedule(), which returns no account ids.
-- Players cannot write profiles: the server does, from the lookup. King/Admin may change roles.
grant select on "kvk-1886".profiles to authenticated;
grant update (role) on "kvk-1886".profiles to authenticated;
grant select, insert, update, delete on "kvk-1886".prep_applications to authenticated;
grant select, insert, update, delete on "kvk-1886".appointments_schedule to authenticated;
grant select on "kvk-1886".day_settings to anon, authenticated;
grant update (auto_assign) on "kvk-1886".day_settings to authenticated;
grant select on "kvk-1886".audit_log to authenticated;
grant all on all tables in schema "kvk-1886" to service_role;

grant execute on function "kvk-1886".get_public_schedule(), "kvk-1886".get_public_waiting() to anon, authenticated;
grant execute on function
  "kvk-1886".title_allowed(integer, text),
  "kvk-1886".current_role_name(),
  "kvk-1886".is_manager(),
  "kvk-1886".is_admin(),
  "kvk-1886".delete_application(uuid, integer),
  "kvk-1886".submit_application(integer, text, text[], jsonb, text),
  "kvk-1886".assign_appointment(uuid, text, text, boolean),
  "kvk-1886".get_schedule_player_ids()
to authenticated;
grant execute on all functions in schema "kvk-1886" to service_role;

---------------------------------------------------------------------------
-- Row Level Security
---------------------------------------------------------------------------
alter table "kvk-1886".profiles              enable row level security;
alter table "kvk-1886".prep_applications     enable row level security;
alter table "kvk-1886".appointments_schedule enable row level security;
alter table "kvk-1886".day_settings          enable row level security;
alter table "kvk-1886".power_snapshots       enable row level security;
alter table "kvk-1886".audit_log             enable row level security;

drop policy if exists audit_admin_read on "kvk-1886".audit_log;
create policy audit_admin_read on "kvk-1886".audit_log
  for select to authenticated
  using ("kvk-1886".is_admin());

drop policy if exists day_settings_read on "kvk-1886".day_settings;
create policy day_settings_read on "kvk-1886".day_settings
  for select to anon, authenticated
  using (true);

drop policy if exists day_settings_manager on "kvk-1886".day_settings;
create policy day_settings_manager on "kvk-1886".day_settings
  for update to authenticated
  using ("kvk-1886".is_manager())
  with check ("kvk-1886".is_manager());

-- profiles
drop policy if exists profiles_select on "kvk-1886".profiles;
create policy profiles_select on "kvk-1886".profiles
  for select to authenticated
  using (id = auth.uid() or "kvk-1886".is_manager());

drop policy if exists profiles_insert_own on "kvk-1886".profiles;
drop policy if exists profiles_update on "kvk-1886".profiles;
create policy profiles_update on "kvk-1886".profiles
  for update to authenticated
  using ("kvk-1886".is_admin())
  with check ("kvk-1886".is_admin());

-- prep_applications: players own their pending rows; managers see and update all
drop policy if exists prep_select on "kvk-1886".prep_applications;
create policy prep_select on "kvk-1886".prep_applications
  for select to authenticated
  using (user_id = auth.uid() or "kvk-1886".is_manager());

drop policy if exists prep_insert_own on "kvk-1886".prep_applications;
create policy prep_insert_own on "kvk-1886".prep_applications
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists prep_update_own on "kvk-1886".prep_applications;
create policy prep_update_own on "kvk-1886".prep_applications
  for update to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists prep_delete_own on "kvk-1886".prep_applications;
create policy prep_delete_own on "kvk-1886".prep_applications
  for delete to authenticated
  using (user_id = auth.uid() and status = 'pending');

drop policy if exists prep_manager_update on "kvk-1886".prep_applications;
create policy prep_manager_update on "kvk-1886".prep_applications
  for update to authenticated
  using ("kvk-1886".is_manager())
  with check ("kvk-1886".is_manager());

-- appointments_schedule: players read their own rows; the rows hold account ids, so not public
drop policy if exists appt_public_read on "kvk-1886".appointments_schedule;
drop policy if exists appt_select on "kvk-1886".appointments_schedule;
create policy appt_select on "kvk-1886".appointments_schedule
  for select to authenticated
  using (user_id = auth.uid() or "kvk-1886".is_manager());

drop policy if exists appt_manager_write on "kvk-1886".appointments_schedule;
create policy appt_manager_write on "kvk-1886".appointments_schedule
  for all to authenticated
  using ("kvk-1886".is_manager())
  with check ("kvk-1886".is_manager());

---------------------------------------------------------------------------
-- Storage: private bucket, one folder per user
---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kvk-1886-verification', 'kvk-1886-verification', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists kvk1886_verification_insert on storage.objects;
create policy kvk1886_verification_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'kvk-1886-verification'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists kvk1886_verification_select on storage.objects;
create policy kvk1886_verification_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'kvk-1886-verification'
    and ((storage.foldername(name))[1] = auth.uid()::text or "kvk-1886".is_manager())
  );

---------------------------------------------------------------------------
-- Bootstrap.
--
-- Make an account that has registered at /login an admin (use 'staff' for staff):
--
--   insert into "kvk-1886".profiles (id, in_game_name, alliance_tag, tc_level, role)
--   select id, 'Admin', '', 0, 'admin' from auth.users where email = 'you@example.com'
--   on conflict (id) do update set role = excluded.role;
---------------------------------------------------------------------------
