import type { Resources } from "@/lib/calculator";
import type { Title } from "@/lib/titles";

export type Role = "player" | "moj" | "king" | "admin";
export type ApplicationStatus = "pending" | "approved" | "rejected";

export interface Profile {
  id: string;
  in_game_name: string;
  alliance_tag: string;
  tc_level: number;
  tc_label: string | null;
  player_id: string | null;
  /** True when the details came from the Player ID lookup. */
  verified: boolean;
  role: Role;
  created_at: string;
}

export interface PrepApplication extends Resources {
  id: string;
  user_id: string;
  day_number: number;
  time_slot: string;
  requested_title: Title;
  /** Day-type share of speedups_mins (construction/research/training). */
  day_speedups_mins: number;
  /** All general speedups declared, and what they are for. Absent or 0 on older rows. */
  general_speedups_mins?: number;
  general_speedups_uses?: string[];
  /** Day 1 only: the part of speedups_mins going to research. */
  research_speedups_mins?: number;
  /** Day 4 only. */
  troop_level?: number;
  troop_mode?: string | null;
  verification_image_url: string | null;
  calculated_prep_points: number;
  status: ApplicationStatus;
  created_at: string;
}

export interface ApplicationWithProfile extends PrepApplication {
  profiles: Pick<Profile, "in_game_name" | "alliance_tag" | "tc_level" | "tc_label" | "player_id" | "verified">;
}

export interface Appointment {
  id: string;
  application_id: string;
  user_id: string;
  day_number: number;
  time_slot: string;
  assigned_title: Title;
  assigned_by: string | null;
  is_locked: boolean;
  /** "auto" rows are re-planned by the website; "manual" rows are staff decisions. */
  source: "auto" | "manual";
}

/** Row returned by "kvk-1886".get_public_schedule(). */
export interface ScheduleEntry extends Resources {
  /** Public on the timetable, by the kingdom's choice. */
  player_id?: string | null;
  research_speedups_mins?: number;
  troop_level?: number;
  troop_mode?: string | null;
  appointment_id: string;
  day_number: number;
  time_slot: string;
  assigned_title: Title;
  is_locked: boolean;
  player_key: number;
  in_game_name: string;
  alliance_tag: string;
  tc_level: number;
  tc_label: string | null;
  calculated_prep_points: number;
}
