import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Records a staff action that changes no table with an audit trigger. Server only; the rest is logged by
 * supabase/schema.sql. A failure is reported on the server and does not undo the action.
 */
export async function logAction(action: string, details = "") {
  const { user, profile, isManager } = await getViewer();
  const admin = createAdminClient();
  if (!user || !profile || !isManager || !admin) return;
  const { error } = await admin
    .from("audit_log")
    .insert({ actor_id: user.id, actor: user.email ?? profile.in_game_name, actor_role: profile.role, action, details });
  if (error) console.error("Could not write the audit log:", error.message);
}
