import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { NavLinks } from "@/components/nav-links";
import type { ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { PUBLIC_APPLICATIONS } from "@/lib/focus";
import { tagText } from "@/lib/player";
import "./globals.css";

export const metadata: Metadata = {
  title: "K1886 Kingdom HQ · KvK",
  description: "KvK Castle Appointment & Point Optimization System for Kingshot Kingdom 1886",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { user, profile, isManager, isAdmin } = await getViewer();
  const links = [
    { href: "/", label: "Event Guide" },
    { href: "/schedule", label: "Timetable" },
    { href: "/points", label: "Point System" },
    ...(PUBLIC_APPLICATIONS ? [{ href: "/apply", label: "Apply" }] : []),
    ...(isManager ? [{ href: "/admin", label: "Command Center" }] : []),
    ...(isAdmin
      ? [
          { href: "/power", label: "Kingdom Power" },
          { href: "/audit", label: "Audit Log" },
        ]
      : []),
  ];

  return (
    <html lang="en" className="dark">
      <body className="antialiased">
        <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2">
            <Link href="/" className="flex items-center gap-2 font-bold text-emerald-300">
              <Image src="/logo.png" alt="" width={36} height={36} />
              <span>
                K1886 <span className="font-normal text-slate-400">Kingdom HQ</span>
              </span>
            </Link>
            <NavLinks links={links} />
            <div className="ml-auto flex items-center gap-3 text-sm">
              {/* Anonymous player sessions get no Sign out: it would orphan their applications. */}
              {user && !user.is_anonymous ? (
                <>
                  <span className="hidden text-slate-400 sm:inline">
                    {profile ? `${tagText(profile.alliance_tag)} ${profile.in_game_name}` : user.email}
                  </span>
                  <form action={signOut}>
                    <Button type="submit" variant="outline" size="sm">
                      Sign out
                    </Button>
                  </form>
                </>
              ) : (
                <Link href="/login" className="rounded-lg px-2 py-2 text-slate-300 hover:text-emerald-300">
                  R4/R5 Sign-in
                </Link>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
