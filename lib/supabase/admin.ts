import { createClient } from "@supabase/supabase-js";
import { DB_SCHEMA, SUPABASE_URL } from "./config";

/**
 * Service-role client: bypasses row-level security. Server code only. It exists so that player
 * details come from the Player ID lookup and cannot be written by the browser.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(SUPABASE_URL, key, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
