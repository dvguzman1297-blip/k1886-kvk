"use client";

import { useState, useTransition } from "react";
import { postScheduleToDiscord, type ActionResult } from "./actions";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed"); // Clipboard needs HTTPS or localhost.
    }
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <Button size="sm" variant="outline" onClick={copy}>
      {state === "copied" ? "Copied ✓" : state === "failed" ? "Select and copy manually" : label}
    </Button>
  );
}

export function DiscordPanel({ day, messages, canPost }: { day: number; messages: string[]; canPost: boolean }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function post() {
    if (!window.confirm(`Post the Day ${day} schedule to the Discord channel? Everyone in the channel will see it.`)) return;
    setResult(null);
    startTransition(async () => {
      try {
        setResult(await postScheduleToDiscord(day));
      } catch {
        setResult({ ok: false, error: "Could not reach the server. Check the channel before trying again." });
      }
    });
  }

  return (
    <Card>
      <CardTitle>Discord notifications</CardTitle>
      {messages.length === 0 && <p className="text-sm text-slate-500">Assign players to generate pings.</p>}
      {messages.length > 0 && canPost && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={pending} onClick={post}>
            {pending ? "Posting…" : "Post to Discord"}
          </Button>
          {result && (
            <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-emerald-300" : "text-sm text-red-300"}>
              {result.ok ? "Posted to Discord ✓" : result.error}
            </p>
          )}
        </div>
      )}
      <div className="space-y-4">
        {messages.map((message, i) => (
          <div key={i} className="space-y-2">
            <textarea
              readOnly
              value={message}
              rows={Math.min(14, message.split("\n").length + 1)}
              aria-label={`Discord message ${i + 1}`}
              className="w-full rounded-md border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-300"
            />
            <CopyButton text={message} label={messages.length > 1 ? `Copy part ${i + 1}/${messages.length}` : "Copy all"} />
          </div>
        ))}
      </div>
    </Card>
  );
}
