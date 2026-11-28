"use client";

import { useRef, useSyncExternalStore, type PointerEvent } from "react";
import { TIME_SLOTS } from "@/lib/slots";
import { applyRange, toLocalTime, zoneName } from "@/lib/timeRange";
import { cn } from "@/lib/utils";

const subscribe = () => () => {};
/** Minutes ahead of UTC; null while rendering on the server. */
const useUtcOffset = () =>
  useSyncExternalStore(
    subscribe,
    () => -new Date().getTimezoneOffset(),
    () => null,
  );

export function SlotPicker({ selected, onChange }: { selected: Set<string>; onChange: (next: Set<string>) => void }) {
  const offset = useUtcOffset();
  const drag = useRef<{ anchor: string; base: Set<string>; moved: boolean } | null>(null);

  const slotAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-slot]")?.dataset.slot;

  function onPointerDown(event: PointerEvent, slot: string) {
    if (event.button !== 0) return;
    drag.current = { anchor: slot, base: new Set(selected), moved: false };
  }

  function onPointerMove(event: PointerEvent) {
    const current = drag.current;
    if (!current) return;
    if (event.pointerType === "mouse" && event.buttons === 0) {
      drag.current = null;
      return;
    }
    const slot = slotAt(event.clientX, event.clientY);
    if (!slot || (!current.moved && slot === current.anchor)) return;
    current.moved = true;
    onChange(applyRange(current.base, current.anchor, slot));
  }

  function onClick(slot: string) {
    // The click that ends a drag must not toggle the first slot back.
    const dragged = drag.current?.moved;
    drag.current = null;
    if (!dragged) onChange(applyRange(selected, slot, slot));
  }

  const showLocal = offset !== null && offset !== 0;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          All times are <strong className="text-amber-300">UTC</strong>
          {showLocal && <> · small times are your device ({zoneName(offset)})</>}
        </span>
        <span>
          {selected.size} selected ·{" "}
          <button type="button" className="cursor-pointer underline" onClick={() => onChange(new Set())}>
            Clear
          </button>
        </span>
      </div>
      {/* pan-y: swiping up/down still scrolls the page, swiping sideways selects. */}
      <div
        className="grid touch-pan-y grid-cols-4 gap-1.5 select-none sm:grid-cols-6 md:grid-cols-8"
        onPointerMove={onPointerMove}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") drag.current = null;
        }}
      >
        {TIME_SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            data-slot={slot}
            aria-label={slot}
            aria-pressed={selected.has(slot)}
            onPointerDown={(e) => onPointerDown(e, slot)}
            onClick={() => onClick(slot)}
            className={cn(
              "cursor-pointer rounded-md border py-1.5 font-mono text-xs",
              selected.has(slot)
                ? "border-amber-400 bg-amber-950/70 text-amber-200"
                : "border-slate-800 text-slate-400 hover:border-slate-600",
            )}
          >
            {slot}
            {showLocal && <span className="block text-[10px] opacity-60">{toLocalTime(slot, offset)}</span>}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Tap a slot, or drag from one to another to mark a whole stretch. A wider window improves your chances.
      </p>
    </div>
  );
}
