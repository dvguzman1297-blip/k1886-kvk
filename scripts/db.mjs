import { createClient } from "@supabase/supabase-js";

/** Service-role client for the backup scripts (reads .env.local via `node --env-file`). */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (.env.local)");
  return createClient(url, key, { db: { schema: "kvk-1886" }, auth: { persistSession: false, autoRefreshToken: false } });
}
