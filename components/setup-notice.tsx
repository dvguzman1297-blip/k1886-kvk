import { Card, CardTitle } from "@/components/ui/card";

export function SetupNotice() {
  return (
    <Card className="border-amber-800">
      <CardTitle>Supabase is not configured</CardTitle>
      <p className="text-sm text-slate-400">
        Copy <code>.env.example</code> to <code>.env.local</code>, fill in your project URL and anon key, run{" "}
        <code>supabase/schema.sql</code>, then restart the server.
      </p>
    </Card>
  );
}
