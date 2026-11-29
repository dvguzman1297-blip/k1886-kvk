"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { submitApplication } from "./actions";
import { EMPTY_MANUAL, PlayerCard, manualDetails, type PlayerState } from "./player-card";
import { SlotPicker } from "./slot-picker";
import { ResourceIcon, type IconName } from "@/components/resource-icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { POINT_VALUES, RESOURCE_LABELS, calculatePrepPoints, formatDuration, formatPoints, type ResourceKey } from "@/lib/calculator";
import {
  DAY_RESOURCES,
  SPEEDUP_USES,
  daysToMinutes,
  generalShare,
  resourcesForDay,
  type SpeedupUse,
} from "@/lib/dayResources";
import { createClient } from "@/lib/supabase/client";
import { VERIFICATION_BUCKET } from "@/lib/supabase/config";
import { slotRanges } from "@/lib/timeRange";
import { DAYS, DAY_CONFIG, titlesForDay, type Day, type Title } from "@/lib/titles";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const APPOINTMENT_DAYS = DAYS.filter((d) => DAY_CONFIG[d].titles.length > 0);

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
  const [day, setDay] = useState<Day>(APPOINTMENT_DAYS.includes(initialDay) ? initialDay : 1);
  const [chosenTitle, setTitle] = useState<Title>("Chief Minister");
  const [slots, setSlots] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<1 | 2>(1);
  const [general, setGeneral] = useState("");
  const [daySpeed, setDaySpeed] = useState("");
  // About the player, not the day, so it survives switching days.
  const [uses, setUses] = useState<SpeedupUse[]>([]);
  const [items, setItems] = useState<Partial<Record<ResourceKey, string>>>({});
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const body = useRef<HTMLDivElement>(null);
  const inDialog = Boolean(onClose);

  const titles = titlesForDay(day);
  const title = titles.includes(chosenTitle) ? chosenTitle : titles[0]!;
  const config = DAY_RESOURCES[day]!;
  const daySpeedIcon = config.speedup.toLowerCase() as IconName;

  const generalMins = daysToMinutes(general);
  const countedGeneral = generalShare(day, generalMins, uses);
  const resources = useMemo(
    () => resourcesForDay(day, { ...items, speedups_mins: countedGeneral + daysToMinutes(daySpeed) }),
    [day, items, countedGeneral, daySpeed],
  );
  const points = calculatePrepPoints(resources);

  /** What still blocks step 1, if anything. */
  function missingInfo(): string | null {
    if (player.manual) {
      const tc = Number(player.manual.tcLevel);
      if (!player.manual.inGameName.trim() || !Number.isInteger(tc) || tc < 1) return "Enter your in-game name and TC level.";
    } else if (!player.found) {
      return "Enter your Player ID and wait for your name to appear.";
    }
    if (generalMins > 0 && uses.length === 0) return "Tick what you will use your general speedups for.";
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
    setDaySpeed("");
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
          daySpeedupsMins: daysToMinutes(daySpeed),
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

  const resourceRow = (
    icon: IconName,
    label: string,
    hint: string,
    unit: string,
    value: string,
    set: (v: string) => void,
    decimal = false,
  ) => (
    <label key={label} className="flex items-center gap-3 px-3 py-2.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-800">
        <ResourceIcon name={icon} className="size-9" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-100">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
      <span className="flex h-11 w-32 shrink-0 items-center rounded-lg border border-slate-700 bg-slate-950/60 focus-within:border-emerald-400 focus-within:ring-1 focus-within:ring-emerald-400 sm:w-40">
        <input
          type="number"
          min={0}
          step={decimal ? "any" : 1}
          inputMode={decimal ? "decimal" : "numeric"}
          placeholder="0"
          aria-label={label}
          value={value}
          onChange={(e) => set(e.target.value)}
          className="h-full w-full min-w-0 bg-transparent px-3 text-right text-base tabular-nums outline-none [appearance:textfield] placeholder:text-slate-600 [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="pr-3 text-xs text-slate-500">{unit}</span>
      </span>
    </label>
  );

  const speedupHint = `${formatPoints(POINT_VALUES.speedups_mins * 1440)} pts per day`;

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
            <h2 className="text-lg leading-tight font-semibold text-slate-50">Apply for {title}</h2>
            <p className="mt-0.5 text-sm text-slate-400">
              Day {day} · {DAY_CONFIG[day].focus} · {DAY_CONFIG[day].buff} buff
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
            <p className="max-w-xs text-sm text-slate-400">
              The MOJ will assign slots. Your time appears on the timetable once it is confirmed. To change it, apply
              again from this browser.
            </p>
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
              <Link href="/apply" className={buttonVariants({ variant: "outline" })} onClick={onClose}>
                My applications
              </Link>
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
                  options={APPOINTMENT_DAYS.map((d) => ({ value: String(d), label: `Day ${d}`, hint: DAY_CONFIG[d].focus }))}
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

              <Section title="Resources to spend" hint={day === 4 ? "Day 4 slots are ranked by these speedups. Decimals are fine for days." : `Only what scores on Day ${day}. Decimals are fine for days.`}>
                <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                  <div>
                    {resourceRow("speedups_mins", "General speedups", speedupHint, "days", general, setGeneral, true)}
                    <fieldset className="px-3 pb-3">
                      <legend className="mb-1.5 text-xs text-slate-400">What will you use general speedups for? Tick all that apply.</legend>
                      <div className="grid grid-cols-3 gap-2">
                        {SPEEDUP_USES.map((use) => (
                          <label
                            key={use}
                            className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-1 text-xs font-medium text-slate-300 capitalize hover:border-slate-500 has-checked:border-emerald-400 has-checked:bg-emerald-950/50 has-checked:text-emerald-200 sm:text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={uses.includes(use)}
                              onChange={(e) => {
                                setUses((s) => (e.target.checked ? [...s, use] : s.filter((u) => u !== use)));
                                setError(null);
                              }}
                              className="accent-emerald-400"
                            />
                            {use}
                          </label>
                        ))}
                      </div>
                      {generalMins > 0 && uses.length > 0 && (
                        <p role="status" className="mt-2 text-xs text-slate-400">
                          {countedGeneral > 0
                            ? `Counted on Day ${day}: ${formatDuration(countedGeneral)} of ${formatDuration(generalMins)}${uses.length > 1 ? `, split ${uses.length} ways` : ""}.`
                            : `Not counted on Day ${day}: ${config.speedup.toLowerCase()} is not ticked.`}
                        </p>
                      )}
                    </fieldset>
                  </div>
                  {resourceRow(daySpeedIcon, `${config.speedup} speedups`, speedupHint, "days", daySpeed, setDaySpeed, true)}
                  {config.items.map((key) =>
                    resourceRow(key, RESOURCE_LABELS[key].label, `${formatPoints(POINT_VALUES[key])} pts each`, "qty", items[key] ?? "", (v) =>
                      setItems((s) => ({ ...s, [key]: v })),
                    ),
                  )}
                </div>
              </Section>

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
              <p className="text-xs text-slate-500">{day === 4 ? "Ranking score" : "Estimated points"}</p>
              <p data-testid="points" className="truncate text-xl font-bold text-emerald-300 tabular-nums">
                {formatPoints(points)}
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

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** Radio buttons drawn as a segmented control. */
function Choice({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: { value: string; label: string; hint?: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="relative flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-lg border border-slate-700 px-2 py-1.5 text-center text-slate-300 hover:border-slate-500 has-checked:border-emerald-400 has-checked:bg-emerald-950/50 has-checked:text-emerald-200 has-focus-visible:outline-2 has-focus-visible:outline-emerald-400"
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            <span className="text-sm font-medium">{o.label}</span>
            {o.hint && <span className="text-xs opacity-70">{o.hint}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
