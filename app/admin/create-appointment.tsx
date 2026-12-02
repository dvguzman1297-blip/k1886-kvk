"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createAppointment } from "./actions";
import { SHORT, useStaffActions } from "./shared";
import { ApplicationFields, Choice, Section, useApplicationFields } from "@/app/apply/application-fields";
import { PlayerCard, manualDetails, type PlayerState } from "@/app/apply/player-card";
import { Button } from "@/components/ui/button";
import { SlotPicker } from "@/app/apply/slot-picker";
import { TIME_SLOTS } from "@/lib/slots";
import { titlesForDay, type Day, type Title } from "@/lib/titles";
import type { ApplicationWithProfile, Appointment } from "@/lib/types";

const NOBODY: PlayerState = { playerId: "", found: null, manual: null };

/** The "Create appointment" button and its popup, where staff seat someone by Player ID. */
export function CreateAppointment({
  day,
  autoAssign,
  applications,
  appointments,
  slot: selectedSlot,
  onCreated,
}: {
  day: Day;
  /** Off: nobody is seated, so what staff add here waits as a request. */
  autoAssign: boolean;
  applications: ApplicationWithProfile[];
  appointments: Appointment[];
  /** The window selected in the Command Center; the form starts there. */
  slot: string;
  onCreated: (slot: string) => void;
}) {
  const titles = titlesForDay(day);
  const dialog = useRef<HTMLDialogElement>(null);
  const [player, setPlayer] = useState<PlayerState>(NOBODY);
  const [slots, setSlots] = useState<Set<string>>(() => new Set([selectedSlot]));
  const [chosenTitle, setTitle] = useState<Title>(titles[0]!);
  const [success, setSuccess] = useState<string | null>(null);
  const router = useRouter();
  const fields = useApplicationFields(day);
  const { error, setError, pending, run } = useStaffActions();
  const title = titles.includes(chosenTitle) ? chosenTitle : titles[0]!;

  const nameOf = (appointment: Appointment) =>
    applications.find((a) => a.id === appointment.application_id)?.profiles.in_game_name ?? "another player";
  const holderAt = (time: string, t: Title) => appointments.find((a) => a.time_slot === time && a.assigned_title === t);
  const chosen = TIME_SLOTS.filter((time) => slots.has(time));
  // Windows someone else holds are not taken from them: the player is added as a request there instead.
  const taken = chosen.flatMap((time) => holderAt(time, title) ?? []);
  // The same person may have applied from more than one device.
  const theirs = new Set(applications.filter((a) => a.profiles.player_id === player.playerId).map((a) => a.user_id));
  const held = appointments.filter((a) => theirs.has(a.user_id));
  const clashes = held.filter((a) => slots.has(a.time_slot));

  const name = player.found?.name ?? player.manual?.inGameName.trim() ?? "";
  const ready = Boolean(player.found) || (Boolean(name) && Number(player.manual?.tcLevel) >= 1);
  const blocked = chosen.length === 0 || clashes.length > 0;

  function open() {
    setPlayer(NOBODY);
    fields.reset();
    setSlots(new Set([selectedSlot]));
    setSuccess(null);
    setError(null);
    dialog.current?.showModal();
  }

  /** Closes the popup and drops anything typed; nothing is saved. */
  function cancel() {
    dialog.current?.close();
    setPlayer(NOBODY);
    fields.reset();
    setSuccess(null);
    setError(null);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ready || blocked || pending) return;
    const missing = fields.missing();
    if (missing) return setError(missing);
    setSuccess(null);
    run(async () => {
      const result = await createAppointment({
        playerId: player.playerId,
        manual: manualDetails(player),
        day,
        slots: chosen,
        title,
        details: {
          resources: fields.resources,
          ownSpeedupsMins: fields.ownMins,
          researchOnDayOne: fields.researchOnDayOne,
          generalSpeedupsMins: fields.generalMins,
          generalSpeedupsUses: fields.uses,
          troopLevel: fields.troopLevel,
          troopMode: fields.troopMode,
        },
      });
      if (result.ok) {
        // Done: close the popup and reload the page's data so the new appointment shows.
        dialog.current?.close();
        setPlayer(NOBODY);
        fields.reset();
        // Shown beside the button, since the popup has closed.
        setSuccess(result.message ?? null);
        onCreated(chosen[0]!);
        router.refresh();
      }
      return result;
    });
  }

  return (
    <>
      <div className="flex flex-col items-end gap-2">
        <Button aria-haspopup="dialog" onClick={open}>
          + Create appointment
        </Button>
        {success && (
          <p role="status" className="max-w-md rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
            {success}
          </p>
        )}
      </div>

      <dialog
        ref={dialog}
        aria-label="Create appointment"
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm open:flex open:flex-col"
      >
        <form onSubmit={onSubmit} noValidate className="flex max-h-[92dvh] min-h-0 flex-1 flex-col">
          {/* Stays in view while the rest scrolls. */}
          <div className="shrink-0 space-y-4 border-b border-slate-800 bg-slate-900 p-4 sm:px-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-slate-50">Create appointment</h2>
                <p className="text-sm text-slate-400">Day {day} · for any player, whether or not they applied</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={cancel}
                className="-mt-1 -mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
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

            {titles.length > 1 && (
              <Section title="Appointment">
                <Choice
                  legend="Title"
                  name="title"
                  value={title}
                  options={titles.map((t) => ({ value: t, label: t }))}
                  onChange={(v) => {
                    setTitle(v as Title);
                    setError(null);
                  }}
                />
              </Section>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain p-4 sm:px-6 [scrollbar-color:#334155_transparent] [scrollbar-width:thin]">
            <ApplicationFields form={fields} onChange={() => setError(null)} />

            <Section title="Time" hint="Pick one or more windows. Blue ones are held by this title and show the player's name.">
              <SlotPicker
                selected={slots}
                onChange={(next) => {
                  setSlots(next);
                  setError(null);
                }}
                taken={Object.fromEntries(
                  TIME_SLOTS.flatMap((time) => {
                    const holder = holderAt(time, title);
                    return holder ? [[time, nameOf(holder)]] : [];
                  }),
                )}
              />
            </Section>
          </div>

          <div className="shrink-0 space-y-3 border-t border-slate-800 bg-slate-900 p-4 sm:px-6">
            <div className="space-y-1 text-sm text-amber-300 empty:hidden">
              {held.length > 0 && <p>This player already has {held.map((a) => `${SHORT[a.assigned_title]} ${a.time_slot}`).join(", ")}.</p>}
              {clashes.length > 0 ? (
                <p>One title per player per time. Deselect {clashes.map((a) => a.time_slot).join(", ")}.</p>
              ) : !autoAssign ? (
                <p>
                  Automatic assignment is off, so this is saved as a waiting request and no name shows on the schedule. {name || "The player"}{" "}
                  is seated when you run automatic assignment.
                </p>
              ) : (
                taken.length > 0 && (
                  <p>
                    {taken.map((a) => `${nameOf(a)} (${a.time_slot})`).join(", ")} already hold{taken.length === 1 ? "s" : ""} their
                    time. {name || "This player"} is added as a request there, and automatic assignment decides later.
                  </p>
                )
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={cancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !ready || blocked}>
                {pending ? "Saving…" : chosen.length > 1 ? `${autoAssign ? "Create" : "Add"} ${chosen.length} ${autoAssign ? "appointments" : "requests"}` : autoAssign ? "Create appointment" : "Add as waiting request"}
              </Button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
