"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ResourceIcon, type IconName } from "@/components/resource-icon";
import { Field, Select } from "@/components/ui/form";
import { POINT_VALUES, RESOURCE_GROUPS, RESOURCE_LABELS, formatDuration, formatPoints, type ResourceKey } from "@/lib/calculator";
import {
  DAY_RESOURCES,
  SPEEDUP_USES,
  TROOP_LEVELS,
  TROOP_MODES,
  TROOP_MODE_NAMES,
  countSpeedups,
  dayPoints,
  dayTypes,
  daysToMinutes,
  fixedUse,
  isRanked,
  resourcesForDay,
  type SpeedupUse,
  type TroopMode,
} from "@/lib/dayResources";
import { isShownItem } from "@/lib/focus";
import type { Day } from "@/lib/titles";

const SPEEDUP_NAMES: Record<SpeedupUse, string> = { construction: "Construction", research: "Research", training: "Training" };

/**
 * What the public application form and the staff "Create appointment" popup both ask for:
 * troops (Day 4) and the resources to spend. Kept in one place so the two cannot drift apart.
 */
export function useApplicationFields(day: Day) {
  const [general, setGeneral] = useState("");
  const [ownSpeed, setOwnSpeed] = useState<Partial<Record<SpeedupUse, string>>>({});
  const [researchOnDayOne, setResearchOnDayOne] = useState(false);
  const [troopLevel, setTroopLevel] = useState<number | null>(null);
  const [troopMode, setTroopMode] = useState<TroopMode | null>(null);
  // About the player, not the day, so it survives switching days.
  const [uses, setUses] = useState<SpeedupUse[]>([]);
  const [items, setItems] = useState<Partial<Record<ResourceKey, string>>>({});

  const types = dayTypes(day, researchOnDayOne);
  const generalMins = types.length ? daysToMinutes(general) : 0;
  const ownMins = Object.fromEntries(SPEEDUP_USES.map((use) => [use, daysToMinutes(ownSpeed[use])]));
  const speedups = countSpeedups(day, { own: ownMins, generalMins, uses, researchOnDayOne });
  const resources = resourcesForDay(day, { ...items, speedups_mins: speedups.speedups_mins });
  const points = dayPoints(day, resources);

  /** What still blocks the form, if anything. */
  function missing(): string | null {
    if (day === 4 && (!troopLevel || !troopMode)) return "Choose your troop level and whether you train, promote or both.";
    if (generalMins > 0 && speedups.general_speedups_uses.length === 0) return "Tick what you will use your general speedups for.";
    return null;
  }

  return {
    day,
    types,
    speedups,
    general,
    setGeneral,
    ownSpeed,
    setOwnSpeed,
    researchOnDayOne,
    setResearchOnDayOne,
    troopLevel,
    setTroopLevel,
    troopMode,
    setTroopMode,
    uses,
    setUses,
    items,
    setItems,
    generalMins,
    ownMins,
    resources,
    points,
    missing,
    /** Switching day clears the per-day speedup boxes. */
    resetDay: () => setOwnSpeed({}),
    /** Back to an empty form. */
    reset: () => {
      setGeneral("");
      setOwnSpeed({});
      setResearchOnDayOne(false);
      setTroopLevel(null);
      setTroopMode(null);
      setUses([]);
      setItems({});
    },
  };
}

export type ApplicationFieldsState = ReturnType<typeof useApplicationFields>;

export function ApplicationFields({ form, onChange }: { form: ApplicationFieldsState; onChange?: () => void }) {
  const { day, types, speedups } = form;
  const config = DAY_RESOURCES[day];
  const countedGeneral = speedups.speedups_mins - speedups.day_speedups_mins;
  const speedupHint = `${formatPoints(POINT_VALUES.speedups_mins * 1440)} pts per day`;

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

  return (
    <>
      {day === 4 && (
        <Section title="Troops" hint="Slots are ranked by training speedups × troop level, so both count.">
          <div className="space-y-3">
            <Field label="Troop level" hint="The level you will train or promote to">
              <Select
                className="h-11 text-base"
                value={form.troopLevel ?? ""}
                onChange={(e) => {
                  form.setTroopLevel(Number(e.target.value) || null);
                  onChange?.();
                }}
              >
                <option value="">Choose a level</option>
                {[...TROOP_LEVELS].reverse().map((level) => (
                  <option key={level} value={level}>
                    Level {level}
                  </option>
                ))}
              </Select>
            </Field>
            <Choice
              clearable
              legend="Train or promote"
              name="troop-mode"
              value={form.troopMode ?? ""}
              options={TROOP_MODES.map((m) => ({ value: m, label: TROOP_MODE_NAMES[m] }))}
              onChange={(v) => {
                form.setTroopMode(v ? (v as TroopMode) : null);
                onChange?.();
              }}
            />
          </div>
        </Section>
      )}

      <Section title="Resources to spend" hint={`${day === 4 ? "Training and general speedups only." : `Only what scores on Day ${day}.`}${types.length ? " Decimals are fine for days." : ""}`}>
        <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
          {types.length > 0 && (
            <div>
              {resourceRow("speedups_mins", "General speedups", speedupHint, "days", form.general, form.setGeneral, true)}
              {!fixedUse(day) && (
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
                          checked={form.uses.includes(use)}
                          onChange={(e) => {
                            form.setUses((s) => (e.target.checked ? [...s, use] : s.filter((u) => u !== use)));
                            onChange?.();
                          }}
                          className="accent-emerald-400"
                        />
                        {use}
                      </label>
                    ))}
                  </div>
                  {form.generalMins > 0 && form.uses.length > 0 && (
                    <p role="status" className="mt-2 text-xs text-slate-400">
                      {countedGeneral > 0
                        ? `Counted on Day ${day}: ${formatDuration(countedGeneral)} of ${formatDuration(form.generalMins)}${form.uses.length > 1 ? `, split ${form.uses.length} ways` : ""}.`
                        : `Not counted on Day ${day}: ${types.join(" or ")} is not ticked.`}
                    </p>
                  )}
                </fieldset>
              )}
            </div>
          )}
          {day === 1 && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5">
              <input
                type="checkbox"
                checked={form.researchOnDayOne}
                onChange={(e) => form.setResearchOnDayOne(e.target.checked)}
                className="mt-1 accent-emerald-400"
              />
              <span className="text-sm text-slate-200">
                I will also use research speedups on Day 1
                <span className="block text-xs text-slate-500">Leave unticked if you are saving them for Day 2.</span>
              </span>
            </label>
          )}
          {types.map((use) =>
            resourceRow(use, `${SPEEDUP_NAMES[use]} speedups`, speedupHint, "days", form.ownSpeed[use] ?? "", (v) =>
              form.setOwnSpeed((s) => ({ ...s, [use]: v })), true,
            ),
          )}
          {config.items.filter(isShownItem).map((key) => {
            const group = RESOURCE_GROUPS.find((g) => g.title.startsWith("Governor") && g.keys[0] === key);
            return (
              <Fragment key={key}>
                {group && <h4 className="bg-slate-800/50 px-3 py-1.5 text-xs font-semibold text-slate-300">{group.title}</h4>}
                {resourceRow(
                  key,
                  RESOURCE_LABELS[key].label,
                  isRanked(day, key) && POINT_VALUES[key] ? `${formatPoints(POINT_VALUES[key])} pts each` : "For staff to see, not ranked",
                  "qty",
                  form.items[key] ?? "",
                  (v) => form.setItems((s) => ({ ...s, [key]: v })),
                )}
              </Fragment>
            );
          })}
        </div>
      </Section>
    </>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** Radio buttons drawn as a segmented control. */
export function Choice({
  legend,
  name,
  value,
  options,
  onChange,
  clearable = false,
}: {
  legend: string;
  name: string;
  value: string;
  options: { value: string; label: string; hint?: string }[];
  onChange: (value: string) => void;
  /** Clicking the chosen option again unselects it (onChange gets ""). */
  clearable?: boolean;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="relative flex min-h-11 flex-1 basis-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-slate-700 px-2 py-1.5 text-center text-slate-300 hover:border-slate-500 has-checked:border-emerald-400 has-checked:bg-emerald-950/50 has-checked:text-emerald-200 has-focus-visible:outline-2 has-focus-visible:outline-emerald-400"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              // A checked radio fires no change event, only a click.
              onClick={() => clearable && value === o.value && onChange("")}
              className="sr-only"
            />
            <span className="text-sm font-medium">{o.label}</span>
            {o.hint && <span className="text-xs opacity-70">{o.hint}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
