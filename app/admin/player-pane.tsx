"use client";

import { PlayerBreakdown } from "@/components/player-breakdown";
import { PlayerId } from "@/components/player-id";
import { RESOURCE_LABELS, formatPoints, pointBreakdown, speedupSummary } from "@/lib/calculator";
import { DAY_RESOURCES, dayTypes } from "@/lib/dayResources";
import { isShownItem } from "@/lib/focus";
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
  const items = pointBreakdown(best).filter((r) => r.key !== "speedups_mins" && isShownItem(r.key));
  const speedupTypes = DAY_RESOURCES[day].speedups;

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
        {!player.verified && " · ID not checked"}
      </p>
      {player.player_id && <PlayerId id={player.player_id} />}
      {items.length > 0 && (
        <p>Has {items.map((r) => `${RESOURCE_LABELS[r.key].short} ${formatPoints(r.quantity)}`).join(" · ")}</p>
      )}
      {speedupTypes.length > 0 && <p>Speedups: {speedupSummary(best, dayTypes(day, Boolean(best.research_speedups_mins)))}</p>}
      <p>Requested time: {requested.length ? `${requested.join(", ")} UTC` : "none"}</p>
      {appointments.map((a) => (
        <p key={a.id} className="text-emerald-300">
          Assigned {a.assigned_title} at {a.time_slot} UTC
        </p>
      ))}
    </PlayerBreakdown>
  );
}
