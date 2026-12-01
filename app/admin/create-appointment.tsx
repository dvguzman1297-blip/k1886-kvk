"use client";

import { useRef, useState, type FormEvent } from "react";
import { createAppointment } from "./actions";
import { SHORT, useStaffActions } from "./shared";
import { PlayerCard, manualDetails, type PlayerState } from "@/app/apply/player-card";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day, type Title } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";

const NOBODY: PlayerState = { playerId: "", found: null, manual: null };

/** The "Create appointment" button and its popup, where staff seat someone by Player ID. */
export function CreateAppointment({
  day,
  applications,
  appointments,
  slot: selectedSlot,
  onCreated,
}: {
  day: Day;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  /** The window selected in the Command Center; the form starts there. */
  slot: string;
  onCreated: (slot: string) => void;
}) {
  const titles = titlesForDay(day);
  const dialog = useRef<HTMLDialogElement>(null);
  const [player, setPlayer] = useState<PlayerState>(NOBODY);
  const [slot, setSlot] = useState(selectedSlot);
  const [chosenTitle, setTitle] = useState<Title>(titles[0]!);
  const [success, setSuccess] = useState<string | null>(null);
  const { error, setError, pending, run } = useStaffActions();
  const title = titles.includes(chosenTitle) ? chosenTitle : titles[0]!;

  const nameOf = (appointment: Appointment) =>
    applications.find((a) => a.id === appointment.application_id)?.profiles.in_game_name ?? "another player";
  const holderAt = (time: string, t: Title) => appointments.find((a) => a.time_slot === time && a.assigned_title === t);
  const current = holderAt(slot, title);
  // The same person may have applied from more than one device.
  const theirs = new Set(applications.filter((a) => a.profiles.player_id === player.playerId).map((a) => a.user_id));
  const held = appointments.filter((a) => theirs.has(a.user_id));
  const here = held.find((a) => a.time_slot === slot);

  const name = player.found?.name ?? player.manual?.inGameName.trim() ?? "";
  const ready = Boolean(player.found) || (Boolean(name) && Number(player.manual?.tcLevel) >= 1);
  const blocked = Boolean(here) || Boolean(current?.is_locked);

  function open() {
    setPlayer(NOBODY);
    setSlot(selectedSlot);
    setSuccess(null);
    setError(null);
    dialog.current?.showModal();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ready || blocked || pending) return;
    if (current && !window.confirm(`Replace ${nameOf(current)} with ${name} as ${title} at ${slot} UTC?`)) return;
    setSuccess(null);
    run(async () => {
      const result = await createAppointment({
        playerId: player.playerId,
        manual: manualDetails(player),
        day,
        slot,
        title,
        replace: Boolean(current),
      });
      if (result.ok) {
        setSuccess(`${name} is now ${title} at ${slot} UTC.`);
        setPlayer(NOBODY);
        onCreated(slot);
      }
      return result;
    });
  }

  return (
    <>
      <Button aria-haspopup="dialog" onClick={open}>
        + Create appointment
      </Button>

      <dialog
        ref={dialog}
        aria-label="Create appointment"
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm"
      >
        <form onSubmit={onSubmit} noValidate className="space-y-4 p-4 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">Create appointment</h2>
            <p className="text-sm text-slate-400">Day {day} · for any player, whether or not they applied</p>
          </div>

          <PlayerCard
            value={player}
            confirmLabel="Found"
            onChange={(next) => {
              setPlayer(next);
              setError(null);
              if (next.playerId) setSuccess(null);
            }}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Time (UTC)">
              <Select
                value={slot}
                onChange={(e) => {
                  setSlot(e.target.value);
                  setError(null);
                }}
              >
                {TIME_SLOTS.map((time) => {
                  const holder = holderAt(time, title);
                  return (
                    <option key={time} value={time}>
                      {time} · {holder ? nameOf(holder) : "Open"}
                    </option>
                  );
                })}
              </Select>
            </Field>
            {titles.length > 1 && (
              <Field label="Title">
                <Select
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value as Title);
                    setError(null);
                  }}
                >
                  {titles.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>

          <div className="space-y-1 text-sm text-amber-300 empty:hidden">
            {held.length > 0 && <p>This player already has {held.map((a) => `${SHORT[a.assigned_title]} ${a.time_slot}`).join(", ")}.</p>}
            {here ? (
              <p>One title per player per time. Choose another time.</p>
            ) : current?.is_locked ? (
              <p>{nameOf(current)} is locked into this time. Unlock it first.</p>
            ) : (
              current && <p>{nameOf(current)} holds this time and will be replaced.</p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          )}
          {success && (
            <p role="status" className="rounded-lg border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-200">
              {success}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => dialog.current?.close()}>
              Close
            </Button>
            <Button type="submit" disabled={pending || !ready || blocked}>
              {pending ? "Saving…" : "Create appointment"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
