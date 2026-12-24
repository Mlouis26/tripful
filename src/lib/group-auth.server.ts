import { hashToken } from "./group-token";
import type { GroupCredentials } from "./group-credentials";

export async function groupAdmin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/** Verify the browser pass, and optionally require the group's organizer. */
export async function verifyGroup(c: GroupCredentials, organizer = false) {
  const db = await groupAdmin();
  const { data } = await db.from("group_members").select("id, token_hash, is_organizer").eq("id", c.memberId).eq("group_id", c.groupId).maybeSingle();
  if (!data || data.token_hash !== (await hashToken(c.token))) throw new Error("Please rejoin this trip.");
  if (organizer && !data.is_organizer) throw new Error("Only the organizer can do that.");
  return db;
}
