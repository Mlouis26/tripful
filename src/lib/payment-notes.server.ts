import { verifyGroup } from "./group-auth.server";
import type { NoteConfirm, NoteId, NoteSend } from "./payment-notes";

/** A guest's own note. The organizer, covered guests, a second waiting note and more than 5 a day are refused in the database call. */
export async function sendNote(data: NoteSend) {
  const db = await verifyGroup(data);
  const { error } = await db.rpc("send_payment_note", { p_group_id: data.groupId, p_member_id: data.memberId, p_amount: data.amount, p_note: data.note });
  if (error) throw new Error(error.message || "Couldn't send your note.");
  return { ok: true };
}

/** A guest takes back their own waiting note. */
export async function cancelNote(data: NoteId) {
  const db = await verifyGroup(data);
  const { error } = await db.from("payment_notes").update({ status: "cancelled", resolved_at: new Date().toISOString() })
    .eq("id", data.noteId).eq("group_id", data.groupId).eq("member_id", data.memberId).eq("status", "pending");
  if (error) throw new Error("Couldn't cancel your note.");
  return { ok: true };
}

/** Organizer only. Confirm records the payment and closes the note in one step; Not received only closes it. */
export async function resolveNote(data: NoteId & { method?: NoteConfirm["method"]; owedAtRecord?: number }, confirm: boolean) {
  const db = await verifyGroup(data, true);
  const { error } = await db.rpc("resolve_payment_note", {
    p_group_id: data.groupId, p_actor_id: data.memberId, p_note_id: data.noteId, p_confirm: confirm,
    p_method: (confirm ? data.method : null) as unknown as string, p_owed: data.owedAtRecord ?? 0,
  });
  if (error) throw new Error(error.message || "Couldn't update this note.");
  return { ok: true };
}
