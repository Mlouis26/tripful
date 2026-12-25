import { verifyGroup } from "./group-auth.server";
import type { BookingSave } from "./bookings";

export async function saveBooking(data: BookingSave) {
  const db = await verifyGroup(data);
  // The group-row lock serializes saves with lock/reopen; permissions are checked inside the transaction.
  const { error } = await db.rpc("save_group_booking", {
    p_group_id: data.groupId, p_actor_id: data.memberId, p_kind: data.kind, p_ref_id: data.refId,
    p_status: data.status, p_assignee_id: data.bookedByMemberId,
    p_book_by: data.bookBy as unknown as string, p_price: data.pricePerPerson as unknown as number,
  });
  if (error) throw new Error(error.message || "Couldn't save this booking.");
  return { ok: true };
}
