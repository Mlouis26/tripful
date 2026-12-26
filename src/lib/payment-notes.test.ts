import { describe, expect, it } from "vitest";
import { canResolveNote, canSendNote, noteConfirmSchema, noteSendSchema, paymentFromNote, NOTE_MAX } from "./payment-notes";
import { canRecordPaymentFor } from "./payments";

const creds = { groupId: "10000000-0000-4000-8000-000000000001", memberId: "10000000-0000-4000-8000-000000000002", token: "0123456789abcdef" };
const noteId = "10000000-0000-4000-8000-000000000009";
const organizer = { isOrganizer: true };
const guest = { isOrganizer: false };

describe("I've sent it notes", () => {
  it("lets a guest send one, never the organizer or a covered guest", () => {
    expect(canSendNote(guest)).toBe(true);
    expect(canSendNote({ isOrganizer: false, covered: false })).toBe(true);
    expect(canSendNote(organizer)).toBe(false);
    expect(canSendNote({ isOrganizer: false, covered: true })).toBe(false);
  });
  it("lets only the organizer confirm or decline, only while waiting, never for their own share", () => {
    expect(canResolveNote(organizer, { status: "pending" }, guest)).toBe(true);
    expect(canResolveNote(guest, { status: "pending" }, guest)).toBe(false);
    expect(canResolveNote(organizer, { status: "confirmed" }, guest)).toBe(false);
    expect(canResolveNote(organizer, { status: "declined" }, guest)).toBe(false);
    expect(canResolveNote(organizer, { status: "cancelled" }, guest)).toBe(false);
    expect(canResolveNote(organizer, { status: "pending" }, organizer)).toBe(false);
  });
  it("takes only an amount and a short note from the guest, dropping a method and anything private", () => {
    const sent = noteSendSchema.parse({ ...creds, amount: 95, note: "  sent this morning ", method: "venmo", cardNumber: "4111111111111111", routingNumber: "021000021", phone: "5125550100" });
    expect(sent).toEqual({ ...creds, amount: 95, note: "sent this morning" });
    expect(noteSendSchema.parse({ ...creds, amount: 95 }).note).toBe("");
    expect(() => noteSendSchema.parse({ ...creds, amount: 0 })).toThrow();
    expect(() => noteSendSchema.parse({ ...creds, amount: 95, note: "x".repeat(NOTE_MAX + 1) })).toThrow();
    expect(noteSendSchema.parse({ ...creds, amount: 95, note: "x".repeat(NOTE_MAX) }).note).toHaveLength(140);
  });
  it("needs the organizer's method to confirm", () => {
    expect(() => noteConfirmSchema.parse({ ...creds, noteId, owedAtRecord: 380 })).toThrow();
    expect(() => noteConfirmSchema.parse({ ...creds, noteId, owedAtRecord: 380, method: "card" })).toThrow();
    expect(noteConfirmSchema.parse({ ...creds, noteId, owedAtRecord: 380, method: "zelle" }).method).toBe("zelle");
  });
  it("turns a confirmed note into a recorded payment with the organizer's chosen method", () => {
    const note = { memberId: creds.memberId, amount: 95, note: "deposit" };
    expect(canRecordPaymentFor(guest)).toBe(true);
    expect(paymentFromNote(note, "cashapp", 380)).toEqual({ memberId: creds.memberId, amount: 95, method: "cashapp", note: "deposit", owedAtRecord: 380 });
  });
});
