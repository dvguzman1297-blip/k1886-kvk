import Link from "next/link";
import { ApplyForm } from "./apply-form";
import { SetupNotice } from "@/components/setup-notice";
import { Card } from "@/components/ui/card";
import { getViewer } from "@/lib/auth";
import { PUBLIC_APPLICATIONS, parseOpenDay } from "@/lib/focus";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const day = parseOpenDay((await searchParams).day);
  const { user, profile, isManager } = await getViewer();

  if (!PUBLIC_APPLICATIONS) {
    // Kept for old links and for sign-in, which lands here by default.
    return (
      <Card className="space-y-2 text-center">
        <h1 className="text-lg font-semibold">Applications are closed</h1>
        <p className="text-sm text-slate-400">Ask a staff member for an appointment.</p>
        <p className="text-sm">
          <Link href={isManager ? "/admin" : "/schedule"} className="text-emerald-300 underline underline-offset-4">
            {isManager ? "Go to the Command Center" : "See the timetable"}
          </Link>
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* The form carries its own visible title. */}
      <h1 className="sr-only">Apply for a castle appointment</h1>
      {!isSupabaseConfigured && <SetupNotice />}

      <ApplyForm key={day} initialDay={day} profile={profile} isGuest={!user || Boolean(user.is_anonymous)} enabled={isSupabaseConfigured} />
    </div>
  );
}
