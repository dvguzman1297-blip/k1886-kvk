import { useState, useTransition } from "react";
import { getScreenshotUrl, type ActionResult } from "./actions";
import type { Title } from "@/lib/titles";
import type { ApplicationWithProfile } from "@/lib/types";

export const SHORT: Record<Title, string> = { "Chief Minister": "CM", "Noble Advisor": "NA", Turn: "Turn" };

/** Reasons staff should look twice at a player before locking them in. */
export function playerFlags(applications: readonly ApplicationWithProfile[], userId: string) {
  const own = applications.filter((a) => a.user_id === userId);
  const profile = own[0]?.profiles;
  const flags: { label: string; tone: "red" | "amber" }[] = [];
  if (!profile) return flags;
  if (!profile.verified) flags.push({ label: "ID not checked", tone: "red" });
  // The same Player ID from a second browser: possibly a new device, possibly an impostor.
  if (profile.player_id && applications.some((a) => a.user_id !== userId && a.profiles.player_id === profile.player_id)) {
    flags.push({ label: "Same ID, other device", tone: "red" });
  }
  if (!own.some((a) => a.verification_image_url)) flags.push({ label: "No screenshot", tone: "amber" });
  return flags;
}

/** Runs staff actions one at a time and keeps the last error to show. */
export function useStaffActions() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.error);
      } catch {
        setError("Could not reach the server. Try again.");
      }
    });
  }

  function openScreenshot(path: string) {
    // Open synchronously so popup blockers allow it, then point it at the signed URL.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    startTransition(async () => {
      const { url, error } = await getScreenshotUrl(path);
      if (url && tab) tab.location.href = url;
      else {
        tab?.close();
        setError(error ?? "Allow pop-ups to view screenshots.");
      }
    });
  }

  return { error, setError, pending, run, openScreenshot };
}
