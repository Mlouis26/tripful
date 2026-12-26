import { z } from "zod";
import { groupCredentials } from "./group-credentials";
import type { MemberView, PollView } from "./group";
import { flightRows, flightStatusLabel } from "./flights";
import { calcTotals, userStays, type TripState } from "./trip";

export type BookingItem = {
  kind: "stay" | "activity"; refId: string; status: "not_booked" | "booked";
  bookedByMemberId: string | null; bookBy: string | null; pricePerPerson: number | null;
  /** True once the organizer has saved this price. Only approved prices change anyone's share. */
  priceApproved: boolean;
  /** When this row last changed; shown as "Last updated" on the final plan. */
  updatedAt?: string | undefined;
};
export type BookingRow = BookingItem & { label: string; needsReview: boolean };
type PickPoll = Pick<PollView, "kind" | "refId" | "label" | "locked" | "notPicked">;
const validDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const date = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === s;
}, "Enter a valid book-by date.");
// Allowlist: unknown fields (including confirmation codes, passenger names and ID) are dropped.
export const bookingSaveSchema = groupCredentials.extend({
  kind: z.enum(["stay", "activity"]), refId: z.string().min(1).max(200),
  status: z.enum(["not_booked", "booked"]), bookedByMemberId: z.string().uuid(),
  bookBy: validDate.nullable(), pricePerPerson: z.number().finite().min(0).max(10000000).nullable(),
});
export type BookingSave = z.infer<typeof bookingSaveSchema>;

export function canEditBooking(me: Pick<MemberView, "id" | "isOrganizer"> | null, row: Pick<BookingRow, "bookedByMemberId" | "needsReview">, finalized: boolean) {
  return !!me && finalized && !row.needsReview && (me.isOrganizer || me.id === row.bookedByMemberId);
}
export function canSaveBooking(me: Pick<MemberView, "id" | "isOrganizer"> | null, row: Pick<BookingRow, "bookedByMemberId" | "needsReview">, finalized: boolean, assigneeId: string) {
  return canEditBooking(me, row, finalized) && (!!me?.isOrganizer || assigneeId === row.bookedByMemberId);
}
const key = (row: { kind: string; refId: string }) => `${row.kind}:${row.refId}`;
export function bookingRows(polls: PickPoll[], items: BookingItem[], organizerId: string | null): BookingRow[] {
  const locked = polls.filter((p) => p.locked && !p.notPicked && (p.kind === "stay" || p.kind === "activity"));
  const rows: BookingRow[] = locked.map((p) => {
    const saved = items.find((b) => key(b) === key(p));
    return {
      kind: p.kind as BookingItem["kind"], refId: p.refId, label: p.label, needsReview: false,
      status: saved?.status ?? "not_booked", bookedByMemberId: saved?.bookedByMemberId ?? organizerId,
      bookBy: saved?.bookBy ?? null, pricePerPerson: saved?.pricePerPerson ?? null, priceApproved: saved?.priceApproved ?? false,
    };
  });
  for (const item of items) {
    if (rows.some((r) => key(r) === key(item))) continue;
    rows.push({ ...item, bookedByMemberId: item.bookedByMemberId ?? organizerId,
      label: polls.find((p) => key(p) === key(item))?.label ?? "Earlier pick", needsReview: true });
  }
  return rows;
}
export const needsBookingPrice = (row: BookingRow) => !row.needsReview && row.status === "booked" && row.pricePerPerson == null;
/** A price typed by the assigned member that the organizer has not approved yet; the estimate still applies. */
export const awaitingPriceApproval = (row: BookingRow) => !row.needsReview && row.status === "booked" && row.pricePerPerson != null && !row.priceApproved;

/** Overlay only. Never mutate the estimate snapshot or save these derived prices into it. */
export function applyBookings(trip: TripState, rows: BookingRow[]): TripState {
  const active = rows.filter((r) => !r.needsReview && r.status === "booked" && r.pricePerPerson != null && r.priceApproved);
  const people = Math.max(1, Math.floor(trip.input.people || 1));
  return { ...trip, suggestions: {
    ...trip.suggestions,
    stays: trip.suggestions.stays.map((s) => {
      const row = active.find((r) => r.kind === "stay" && r.refId === s.id);
      return row && userStays([s]).length ? { ...s, totalPrice: row.pricePerPerson! * people } : s;
    }),
    activities: trip.suggestions.activities.map((a) => {
      const row = active.find((r) => r.kind === "activity" && r.refId === a.id);
      if (!row) return a;
      const { groupTotal: _estimate, ...rest } = a;
      return { ...rest, costPerPerson: row.pricePerPerson! };
    }),
  } };
}
export function bookingFlights(trip: TripState) {
  return flightRows(trip.input).flatMap((r) => r.flight ? [{ id: r.flight.id, city: r.city, label: flightStatusLabel[r.flight.status], booked: r.flight.status === "booked", pricePerPerson: r.flight.pricePerPerson ?? null }] : []);
}
export function bookingSummary(trip: TripState, rows: BookingRow[]) {
  const active = rows.filter((r) => !r.needsReview);
  const flights = bookingFlights(trip);
  const estimated = calcTotals(trip).perPerson;
  const current = calcTotals(applyBookings(trip, rows)).perPerson;
  const difference = current - estimated;
  return { booked: active.filter((r) => r.status === "booked").length + flights.filter((f) => f.booked).length,
    count: active.length + flights.length, estimated, current, difference, higher: difference > 0.005 };
}
