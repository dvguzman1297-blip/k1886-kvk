import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Profile, Role } from "@/lib/types";

export function isManagerRole(role: Role | undefined) {
  return role === "staff" || role === "admin";
}

/** The verified user and their profile, deduplicated per request. */
export const getViewer = cache(async () => {
  if (!isSupabaseConfigured) return { user: null, profile: null, isManager: false, isAdmin: false };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, profile: null, isManager: false, isAdmin: false };

  const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  const profile = data as Profile | null;
  return { user, profile, isManager: isManagerRole(profile?.role), isAdmin: profile?.role === "admin" };
});
