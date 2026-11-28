"use client";

import { PlayerBreakdown } from "@/components/player-breakdown";
import { RESOURCE_LABELS, formatDuration, formatPoints, pointBreakdown } from "@/lib/calculator";
import { DAY_RESOURCES } from "@/lib/dayResources";
import { rankApplicants } from "@/lib/matching";
import { tagText, tcText } from "@/lib/player";
import { slotRanges } from "@/lib/timeRange";
import type { Day } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";

interface Props {
  day: Day;
  /** This player's applications for the day. */
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  onClose: () => void;
}

/** Everything one player declared for the day, with the details only staff may see. */
export function PlayerPane({ day, applications, appointments, onClose }: Props) {
  // Requests can differ in what they declare (CM vs NA); show the highest-scoring one.
  const best = rankApplicants(applications)[0];
  const player = best.profiles;
  const requested = slotRanges(applications.filter((a) => a.status !== "rejected").map((a) => a.time_slot));
  const items = pointBreakdown(best).filter((r) => r.key !== "speedups_mins");
  const dayType = DAY_RESOURCES[day]?.speedup;
  const general = best.speedups_mins - best.day_speedups_mins;

  return (
    <PlayerBreakdown
      day={day}
      declared={best}
      tcLevel={player.tc_level}
      onClose={onClose}
      title={
        <>
          {tagText(player.alliance_tag)}
          {player.in_game_name}
        </>
      }
    >
      <p>
        {tcText(player)}
        {player.player_id && ` · ID ${player.player_id}`}
        {!player.verified && " · ID not checked"}
      </p>
      {items.length > 0 && (
        <p>Has {items.map((r) => `${RESOURCE_LABELS[r.key].short} ${formatPoints(r.quantity)}`).join(" · ")}</p>
      )}
      <p>
        Speedups: general {formatDuration(general)} · {dayType?.toLowerCase()} {formatDuration(best.day_speedups_mins)}
      </p>
      <p>Requested time: {requested.length ? `${requested.join(", ")} UTC` : "none"}</p>
      {appointments.map((a) => (
        <p key={a.id} className="text-emerald-300">
          Assigned {a.assigned_title} at {a.time_slot} UTC
        </p>
      ))}
    </PlayerBreakdown>
  );
}
