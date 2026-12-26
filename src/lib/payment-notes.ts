// "I've sent it" notes: a guest says they sent money; only the organizer's Confirm records a payment.
// Nothing here holds card or bank details: a note is an amount and a short free-text line.
import { z } from "zod";
import { groupCredentials } from "./group-credentials";
import { canRecordPaymentFor, type PaymentMethod } from "./payments";

export const NOTE_MAX = 140;
export const NOTE_PRIVACY_LINE = "Don't include card or bank details.";
export type PaymentNote = { id: string; memberId: string; amount: number; note: string; status: "pending" | "declined"; createdAt: string };

/** What a guest may send: an amount and a short note. Anything else, a method included, is dropped. */
export const noteSendSchema = groupCredentials.extend({
  amount: z.number().positive().max(1000000),
  note: z.string().trim().max(NOTE_MAX).default(""),
});
export const noteIdSchema = groupCredentials.extend({ noteId: z.string().uuid() });
/** The organizer says how it was paid when confirming. */
export const noteConfirmSchema = noteIdSchema.extend({
  method: z.enum(["venmo", "zelle", "cashapp", "cash", "other"]),
  owedAtRecord: z.number().min(0).max(10000000),
});
export type NoteSend = z.infer<typeof noteSendSchema>;
export type NoteId = z.infer<typeof noteIdSchema>;
export type NoteConfirm = z.infer<typeof noteConfirmSchema>;

/** Guests who owe money may say they sent some. Never the organizer, never someone covered by the group. */
export function canSendNote(me: { isOrganizer: boolean; covered?: boolean | undefined }) {
  return !me.isOrganizer && !me.covered;
}
/** Only the organizer confirms or declines, only while the note is waiting, and never for their own share. */
export function canResolveNote(actor: { isOrganizer: boolean }, note: { status: string }, sender: { isOrganizer: boolean }) {
  return actor.isOrganizer && note.status === "pending" && canRecordPaymentFor(sender);
}
/** The payment a confirmed note becomes: the guest's amount and note, the organizer's method. */
export function paymentFromNote(note: Pick<PaymentNote, "memberId" | "amount" | "note">, method: PaymentMethod, owedAtRecord: number) {
  return { memberId: note.memberId, amount: note.amount, method, note: note.note, owedAtRecord };
}
