import type { Metadata } from "next";
import { ScoringTable } from "@/components/scoring-table";

export const metadata: Metadata = { title: "Point System · K1886 Kingdom HQ" };

export default function PointsPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">Point System</h1>
        <p className="text-sm text-slate-400">What scores on each preparation day, and how much.</p>
      </header>
      <ScoringTable />
    </div>
  );
}
