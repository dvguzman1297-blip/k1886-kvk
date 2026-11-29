import { ApplyForm } from "./apply-form";
import { SetupNotice } from "@/components/setup-notice";
import { getViewer } from "@/lib/auth";
import { parseOpenDay } from "@/lib/focus";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const day = parseOpenDay((await searchParams).day);
  const { user, profile } = await getViewer();

  return (
    <div className="space-y-5">
      {/* The form carries its own visible title. */}
      <h1 className="sr-only">Apply for a castle appointment</h1>
      {!isSupabaseConfigured && <SetupNotice />}

      <ApplyForm key={day} initialDay={day} profile={profile} isGuest={!user || Boolean(user.is_anonymous)} enabled={isSupabaseConfigured} />
    </div>
  );
}
