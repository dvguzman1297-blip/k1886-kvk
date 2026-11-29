"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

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
