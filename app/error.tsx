"use client";

import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="border-red-900">
      <CardTitle>Something went wrong</CardTitle>
      <p className="mb-3 text-sm text-slate-400">
        {error.digest ? `Check the server log (ref ${error.digest}).` : error.message}
      </p>
      <p className="mb-4 text-sm text-slate-500">
        First-time setup: confirm <code>supabase/schema.sql</code> has run and <code>kvk-1886</code> is listed under
        API &gt; Exposed schemas.
      </p>
      <Button onClick={reset}>Try again</Button>
    </Card>
  );
}
