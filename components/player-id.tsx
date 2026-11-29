"use client";

import { CopyButton } from "@/components/copy-button";

export function PlayerId({ id }: { id: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span>
        Player ID <span className="font-mono text-slate-200 select-all">{id}</span>
      </span>
      <CopyButton text={id} label="Copy Player ID" />
    </div>
  );
}
