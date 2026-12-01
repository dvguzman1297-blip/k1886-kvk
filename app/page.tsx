import Link from "next/link";
import { redirect } from "next/navigation";
import { DailyGuide, EventCountdown } from "@/components/event-countdown";
import { buttonVariants } from "@/components/ui/button";
import { PUBLIC_APPLICATIONS } from "@/lib/focus";
import { isDay } from "@/lib/titles";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  // The timetable used to live here; shared links with a day keep working.
  const day = Number((await searchParams).day);
  if (isDay(day)) redirect(`/schedule?day=${day}`);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold sm:text-2xl">Kingdom of Power · KvK Event Guide</h1>
        {PUBLIC_APPLICATIONS && (
          <Link href="/apply" className={buttonVariants({})}>
            Apply for an appointment
          </Link>
        )}
      </header>

      <EventCountdown />
      <DailyGuide />
    </div>
  );
}
