"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { submitApplication } from "./actions";
import { ApplicationFields, Choice, Section, useApplicationFields } from "./application-fields";
import { EMPTY_MANUAL, PlayerCard, manualDetails, type PlayerState } from "./player-card";
import { SlotPicker } from "./slot-picker";
import { ScheduleDisclaimer } from "@/components/schedule-disclaimer";
import { Button } from "@/components/ui/button";
import { formatPoints } from "@/lib/calculator";
import { rankScore } from "@/lib/matching";
import { createClient } from "@/lib/supabase/client";
import { OPEN_DAYS, parseOpenDay } from "@/lib/focus";
import { VERIFICATION_BUCKET } from "@/lib/supabase/config";
import { slotRanges } from "@/lib/timeRange";
import { DAY_CONFIG, titlesForDay, type Day, type Title } from "@/lib/titles";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * Players never see a sign-in: the first submission creates an anonymous Supabase
 * session, so row-level security still ties applications to this browser.
 * A different Player ID starts a new identity, so that one person's
 * applications are never renamed by the next (shared device, applying for a friend).
 */
async function ensurePlayerSession(previousId: string | null | undefined, playerId: string) {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (user && !(user.is_anonymous && previousId && previousId !== playerId)) return { supabase, userId: user.id };

  if (user) await supabase.auth.signOut({ scope: "local" });
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`Could not start a session: ${error?.message ?? "no user returned"}`);
  return { supabase, userId: data.user.id };
}

export function ApplyForm({
  initialDay,
  onClose,
  profile,
  isGuest,
  enabled,
}: {
  initialDay: Day;
  /** Set when shown in a popup: adds a close button and scrolls inside the popup. */
  onClose?: () => void;
  profile: Profile | null;
  isGuest: boolean;
  enabled: boolean;
}) {
  const [player, setPlayer] = useState<PlayerState>(() => ({
    playerId: profile?.player_id ?? "",
    found: profile?.verified
      ? { name: profile.in_game_name, allianceTag: profile.alliance_tag, tcLevel: profile.tc_level, tcLabel: profile.tc_label }
      : null,
    manual: null,
  }));
  const [day, setDay] = useState<Day>(() => parseOpenDay(initialDay));
  const [chosenTitle, setTitle] = useState<Title>("Chief Minister");
  const [slots, setSlots] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<1 | 2>(1);
  const fields = useApplicationFields(day);
  const { resources, points, troopLevel, troopMode, uses, researchOnDayOne, generalMins, ownMins } = fields;
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const body = useRef<HTMLDivElement>(null);
  const inDialog = Boolean(onClose);

  const titles = titlesForDay(day);
  const title = titles.includes(chosenTitle) ? chosenTitle : titles[0]!;

  /** What still blocks step 1, if anything. */
  function missingInfo(): string | null {
    if (player.manual) {
      const tc = Number(player.manual.tcLevel);
      if (!player.manual.inGameName.trim() || !Number.isInteger(tc) || tc < 1) return "Enter your in-game name and TC level.";
    } else if (!player.found) {
      return "Enter your Player ID and wait for your name to appear.";
    }
    const fieldsMissing = fields.missing();
    if (fieldsMissing) return fieldsMissing;
    if (file && (!IMAGE_TYPES[file.type] || file.size > MAX_IMAGE_BYTES)) {
      return "Screenshot must be a PNG, JPEG or WebP up to 5 MB.";
    }
    return null;
  }

  function goTo(next: 1 | 2) {
    setError(null);
    setStep(next);
    if (inDialog) body.current?.scrollTo({ top: 0 });
    else window.scrollTo({ top: 0 });
  }

  function pickDay(next: Day) {
    setDay(next);
    fields.resetDay();
    setSlots(new Set());
    setError(null);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const missing = missingInfo();
    if (missing) {
      setStep(1);
      return setError(missing);
    }
    if (step === 1) return goTo(2);
    if (!enabled) return;
    if (slots.size === 0) return setError("Select at least one time slot.");

    startTransition(async () => {
      try {
        const { supabase, userId } = await ensurePlayerSession(profile?.player_id, player.playerId);
        let imagePath: string | null = null;
        if (file) {
          const path = `${userId}/day${day}-${crypto.randomUUID()}.${IMAGE_TYPES[file.type]}`;
          const upload = await supabase.storage.from(VERIFICATION_BUCKET).upload(path, file);
          if (upload.error) return setError(`Upload failed: ${upload.error.message}`);
          imagePath = path;
        }
        const response = await submitApplication({
          playerId: player.playerId,
          manual: manualDetails(player),
          day,
          title,
          slots: [...slots],
          resources,
          ownSpeedupsMins: ownMins,
          researchOnDayOne,
          troopLevel,
          troopMode,
          generalSpeedupsMins: generalMins,
          generalSpeedupsUses: uses,
          imagePath,
        });
        if (!response.ok) {
          setError(response.error);
          if (response.allowManual) {
            setPlayer((p) => ({ ...p, found: null, manual: p.manual ?? EMPTY_MANUAL }));
            setStep(1);
          }
          return;
        }
        setSuccess(response.message);
        setFile(null);
      } catch (e) {
        const message = e instanceof Error && e.message.startsWith("Could not start") ? e.message : null;
        setError(message ?? "Could not reach the server. Try again.");
      }
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className={cn(
        "flex flex-col bg-slate-900",
        inDialog ? "h-full min-h-0" : "mx-auto w-full max-w-2xl rounded-2xl border border-slate-800",
      )}
    >
      <header className="shrink-0 border-b border-slate-800 px-4 pt-4 pb-3 sm:px-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg leading-tight font-semibold text-slate-50">
              {title === "Turn" ? `Apply for a Day ${day} turn` : `Apply for ${title}`}
            </h2>
            <p className="mt-0.5 text-sm text-slate-400">
              Day {day} · {DAY_CONFIG[day].focus}
              {DAY_CONFIG[day].buff && ` · ${DAY_CONFIG[day].buff} buff`}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="-mt-1 -mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
        {!success && (
          <ol aria-label="Progress" className="mt-3 grid grid-cols-2 gap-2">
            {(["Your info", "Availability"] as const).map((label, i) => (
              <li key={label} aria-current={step === i + 1 ? "step" : undefined}>
                <span className={cn("block h-1 rounded-full", step > i ? "bg-emerald-400" : "bg-slate-700")} />
                <span className={cn("mt-1.5 block text-xs font-medium", step === i + 1 ? "text-slate-100" : "text-slate-500")}>
                  {i + 1}. {label}
                </span>
              </li>
            ))}
          </ol>
        )}
      </header>

      <div
        ref={body}
        className={cn(
          "relative px-4 py-5 sm:px-6",
          inDialog && "min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-color:#334155_transparent] [scrollbar-width:thin]",
        )}
      >
        {success ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="glow-green flex size-14 items-center justify-center rounded-full bg-emerald-950 text-2xl text-emerald-300">✓</span>
            <p role="status" className="text-base font-semibold text-slate-100">
              {success}
            </p>
            <p className="max-w-xs text-sm font-medium text-emerald-300">
              If you qualify for an appointment, you&apos;ll be notified in game.
            </p>
            <ScheduleDisclaimer compact className="max-w-sm text-left" />
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setSuccess(null);
                  setSlots(new Set());
                  goTo(1);
                }}
              >
                New application
              </Button>
              {onClose && <Button onClick={onClose}>Done</Button>}
            </div>
          </div>
        ) : (
          <>
            {/* Both steps stay mounted so nothing typed or attached is lost. */}
            <div hidden={step !== 1} className="space-y-7">
              <Section title="Player">
                <PlayerCard value={player} onChange={(next) => { setPlayer(next); setError(null); }} />
                {isGuest && profile?.player_id && player.playerId && player.playerId !== profile.player_id && (
                  <p className="mt-2 text-sm text-amber-300">
                    This browser last applied as {profile.in_game_name}. Submitting registers a new player;{" "}
                    {profile.in_game_name}&apos;s applications stay unchanged.
                  </p>
                )}
              </Section>

              <Section title="Appointment">
                <Choice
                  legend="Prep day"
                  name="day"
                  value={String(day)}
                  options={OPEN_DAYS.map((d) => ({ value: String(d), label: `Day ${d}`, hint: DAY_CONFIG[d].focus }))}
                  onChange={(v) => pickDay(Number(v) as Day)}
                />
                {titles.length > 1 && (
                  <div className="mt-3">
                    <Choice
                      legend="Title"
                      name="title"
                      value={title}
                      options={titles.map((t) => ({ value: t, label: t }))}
                      onChange={(v) => setTitle(v as Title)}
                    />
                  </div>
                )}
              </Section>

              <ApplicationFields form={fields} onChange={() => setError(null)} />

              <Section title="Screenshot" hint="Optional. Visible only to you, the MOJ and the King.">
                <label className="relative flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-700 px-4 py-3 focus-within:border-emerald-400 hover:border-slate-500">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                  </svg>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-200">{file ? file.name : "Upload your backpack"}</span>
                    <span className="block text-xs text-slate-500">PNG, JPEG or WebP, up to 5 MB</span>
                  </span>
                  <input
                    type="file"
                    aria-label="Verification screenshot"
                    accept={Object.keys(IMAGE_TYPES).join(",")}
                    disabled={!enabled}
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              </Section>
            </div>

            <div hidden={step !== 2}>
              <Section title="When are you available?" hint="If higher scores take all your times, you may be given a later one.">
                <SlotPicker selected={slots} onChange={setSlots} />
                {slots.size > 0 && (
                  <p className="mt-3 rounded-lg bg-slate-800/60 px-3 py-2 text-sm text-slate-300">
                    {slotRanges([...slots]).join(", ")} UTC
                  </p>
                )}
                <ScheduleDisclaimer compact className="mt-3" />
              </Section>
            </div>
          </>
        )}
      </div>

      {!success && (
        <footer className={cn("shrink-0 border-t border-slate-800 bg-slate-900 px-4 py-3 sm:px-6", !inDialog && "sticky bottom-0 rounded-b-2xl")}>
          {error && (
            <p role="alert" className="mb-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <div className="mr-auto min-w-0">
              <p className="text-xs text-slate-500">
                {day === 4 ? `Ranking score${troopLevel ? ` · speedups × Lv ${troopLevel}` : ""}` : "Estimated points"}
              </p>
              <p data-testid="points" className="truncate text-xl font-bold text-emerald-300 tabular-nums">
                {formatPoints(rankScore({ calculated_prep_points: points, troop_level: day === 4 ? (troopLevel ?? 0) : 0 }))}
              </p>
            </div>
            {/* Distinct keys keep one click from acting on both steps' buttons. */}
            {step === 1 ? (
              // A submit button, so that Enter in any step 1 field continues too.
              <Button key="continue" type="submit" className="h-11 px-8">
                Continue
              </Button>
            ) : (
              <div key="submit" className="flex gap-2">
                <Button variant="outline" className="h-11" onClick={() => goTo(1)} disabled={pending}>
                  Back
                </Button>
                <Button type="submit" className="h-11" disabled={pending || !enabled}>
                  {pending ? "Submitting…" : "Submit application"}
                </Button>
              </div>
            )}
          </div>
        </footer>
      )}
    </form>
  );
}
