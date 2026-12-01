"use client";

import { findPlayer, type ManualDetails } from "./actions";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Field, Input } from "@/components/ui/form";
import { tagText, tcText } from "@/lib/player";

export interface FoundPlayer {
  name: string;
  allianceTag: string;
  tcLevel: number;
  tcLabel: string | null;
}

export interface PlayerState {
  playerId: string;
  found: FoundPlayer | null;
  /** Non-null only while the lookup service is unavailable. */
  manual: { inGameName: string; allianceTag: string; tcLevel: string } | null;
}

export const EMPTY_MANUAL = { inGameName: "", allianceTag: "", tcLevel: "" };

export function manualDetails(state: PlayerState): ManualDetails | null {
  return state.manual && { ...state.manual, tcLevel: Number(state.manual.tcLevel) };
}

/** Wait this long after the last keystroke before looking the ID up. */
const TYPING_PAUSE_MS = 900;
/** Shorter IDs are only looked up on Enter, so half-typed ones are not sent. */
const MIN_AUTO_LENGTH = 6;

export function PlayerCard({
  value,
  onChange,
  confirmLabel = "Is this you?",
}: {
  value: PlayerState;
  onChange: (next: PlayerState) => void;
  /** Badge beside the player the lookup found. */
  confirmLabel?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const { playerId, found, manual } = value;
  // Replies for an ID the player has since edited are ignored.
  const wanted = useRef(playerId);
  const latest = useRef({ manual, onChange });
  useEffect(() => {
    latest.current = { manual, onChange };
  });

  const find = useCallback(async (id: string) => {
    if (!/^\d{3,20}$/.test(id)) return setError("Enter your numeric Player ID.");
    wanted.current = id;
    setError(null);
    setSearching(true);
    try {
      const result = await findPlayer(id);
      if (wanted.current !== id) return;
      if (result.ok) {
        const { name, allianceTag, tcLevel, tcLabel } = result.player;
        latest.current.onChange({ playerId: id, found: { name, allianceTag, tcLevel, tcLabel }, manual: null });
      } else {
        setError(result.error);
        latest.current.onChange({
          playerId: id,
          found: null,
          manual: result.allowManual ? (latest.current.manual ?? EMPTY_MANUAL) : null,
        });
      }
    } catch {
      if (wanted.current === id) setError("Could not reach the server. Press Enter to try again.");
    } finally {
      if (wanted.current === id) setSearching(false);
    }
  }, []);

  const needsLookup = !found && !manual && playerId.length >= MIN_AUTO_LENGTH;
  useEffect(() => {
    if (!needsLookup) return;
    const timer = setTimeout(() => void find(playerId), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [needsLookup, playerId, find]);

  const setManual = (patch: Partial<typeof EMPTY_MANUAL>) =>
    onChange({ ...value, manual: { ...(manual ?? EMPTY_MANUAL), ...patch } });

  return (
    <div>
      <div>
        <Field label="Player ID" hint="On your in-game profile">
          <Input
            className="h-11 text-base"
            placeholder="e.g. 123456789"
            inputMode="numeric"
            autoComplete="off"
            value={playerId}
            onChange={(e) => {
              const id = e.target.value.replace(/\D/g, "").slice(0, 20);
              wanted.current = id;
              setError(null);
              setSearching(false);
              onChange({ playerId: id, found: null, manual: null });
            }}
            onKeyDown={(e) => {
              // Enter looks the player up instead of submitting the form.
              if (e.key === "Enter") {
                e.preventDefault();
                void find(playerId);
              }
            }}
          />
        </Field>
      </div>

      <div aria-live="polite">
        {searching && <p className="mt-2 text-sm text-slate-400">Looking up…</p>}
        {error && !searching && <p className="mt-2 text-sm text-red-300">{error}</p>}
      </div>

      {found && (
        <div data-testid="found-player" className="glow-green mt-3 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2">
          <span className="dot-green" aria-hidden />
          <span className="font-semibold break-all">{found.name}</span>
          <span className="text-sm text-slate-400">
            {[tagText(found.allianceTag), tcText({ tc_level: found.tcLevel, tc_label: found.tcLabel })].filter(Boolean).join(" · ")}
          </span>
          <Badge tone="green" className="ml-auto">
            {confirmLabel}
          </Badge>
        </div>
      )}

      {manual && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="In-game name">
            <Input maxLength={40} value={manual.inGameName} onChange={(e) => setManual({ inGameName: e.target.value })} />
          </Field>
          <Field label="Alliance tag" hint="Optional">
            <Input maxLength={10} value={manual.allianceTag} onChange={(e) => setManual({ allianceTag: e.target.value })} />
          </Field>
          <Field label="TC level">
            <Input type="number" min={1} max={200} value={manual.tcLevel} onChange={(e) => setManual({ tcLevel: e.target.value })} />
          </Field>
        </div>
      )}
    </div>
  );
}
