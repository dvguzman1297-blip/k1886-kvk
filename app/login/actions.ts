"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { makeLimiter } from "@/lib/rateLimit";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

export type AuthState = { error?: string; message?: string };

const tooManyAttempts = makeLimiter(10);

export async function authenticate(_prev: AuthState, form: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured) return { error: "Supabase is not configured." };

  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeNextPath(form.get("next"), "/admin");
  if (!email || password.length < 8) return { error: "Enter an email and a password of at least 8 characters." };

  const h = await headers();
  // Slows password guessing. Per server instance; Supabase has its own limits behind this.
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  if (tooManyAttempts(ip)) return { error: "Too many attempts. Wait a minute and try again." };

  const supabase = await createClient();
  if (form.get("intent") === "signup") {
    const origin = h.get("origin") ?? "";
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // Supabase only honours URLs on its redirect allow-list.
      options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) return { error: error.message };
    if (!data.session) return { message: "Check your email to confirm the account, then sign in." };
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
  }

  revalidatePath("/", "layout");
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
