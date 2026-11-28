"use client";

import { useEffect, useRef, useState } from "react";
import { ApplyForm } from "@/app/apply/apply-form";
import { Button } from "@/components/ui/button";
import { DAY_CONFIG, type Day } from "@/lib/titles";
import type { Profile } from "@/lib/types";

export interface Applicant {
  profile: Profile | null;
  isGuest: boolean;
  enabled: boolean;
}

/** The "Apply" button and the application form as a popup. */
export function ApplyDialog({ day, applicant }: { day: Day; applicant: Applicant }) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** The day the form was opened for; null until first opened. */
  const [formDay, setFormDay] = useState<Day | null>(null);
  const [open, setOpen] = useState(false);
  const { titles, focus } = DAY_CONFIG[day];

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) {
      element.showModal();
      // With a mouse, start in the Player ID box. On touch screens that would pop up the keyboard.
      const first = window.matchMedia("(pointer: fine)").matches
        ? element.querySelector<HTMLInputElement>("input[inputmode='numeric']")
        : null;
      (first && !first.value ? first : element).focus();
    }
    // Keep the page behind from scrolling.
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      {titles.length > 0 && (
        <Button
          className="h-12 w-full text-base"
          aria-haspopup="dialog"
          onClick={() => {
            setFormDay(day);
            setOpen(true);
          }}
        >
          + Apply for Day {day} · {focus}
        </Button>
      )}

      {/* Stays mounted once opened, so closing by accident loses nothing. */}
      <dialog
        ref={dialog}
        tabIndex={-1}
        onClose={() => setOpen(false)}
        aria-label="Apply for an appointment"
        className="m-auto h-dvh max-h-dvh w-full max-w-full overflow-hidden border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl outline-none backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm sm:h-[min(46rem,92dvh)] sm:max-w-xl sm:rounded-2xl sm:border"
      >
        {formDay !== null && (
          <ApplyForm key={formDay} initialDay={formDay} onClose={() => dialog.current?.close()} {...applicant} />
        )}
      </dialog>
    </>
  );
}
