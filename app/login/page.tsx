import { LoginForm } from "./login-form";
import { SetupNotice } from "@/components/setup-notice";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeNextPath } from "@/lib/utils";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (!isSupabaseConfigured) return <SetupNotice />;
  return (
    <Card className="mx-auto max-w-sm">
      <h1 className="mb-2 text-lg font-semibold">R4/R5 Sign-in</h1>
      <p className="mb-4 text-sm text-slate-400">For R4 and R5 officers who manage appointments. Players apply without an account.</p>
      <LoginForm next={safeNextPath(next, "/admin")} />
    </Card>
  );
}
