"use client";

import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="border-red-900">
      <CardTitle>Something went wrong</CardTitle>
      <p className="mb-3 text-sm text-slate-400">
        {error.digest ? `Try again. If it keeps happening, give your admin this reference: ${error.digest}` : "Try again."}
      </p>
      <Button onClick={reset}>Try again</Button>
    </Card>
  );
}
