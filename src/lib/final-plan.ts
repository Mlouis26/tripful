// Read-only "Final plan" view of a finalized group: what one viewer sees about their own flight, the stay and their share.
import type { BookingRow } from "./bookings";
import { flightForCity, type SavedFlight } from "./flights";
import type { MemberView } from "./group";
import { defaultMilestones, dueNow, localToday, memberShares, nextDue, type PaymentRow, type PaymentSettings } from "./payments";
import { userStays, type Stay, type TripInput, type TripState } from "./trip";

/** The flight saved for the viewer's own departure city, and never any other city's. */
export function viewerFlight(input: Pick<TripInput, "flights">, origin: string | null | undefined): SavedFlight | undefined {
  return origin ? flightForCity(input, origin) : undefined;
}

export type BookedBadge = "Booked" | "Not booked yet";
const badgeKey = (kind: string, id: string) => `${kind}:${id}`;
/** Booking status per locked stay or activity. Rows marked Needs review are left out. */
export function bookedBadges(rows: Pick<BookingRow, "kind" | "refId" | "status" | "needsReview">[]): Record<string, BookedBadge> {
  const out: Record<string, BookedBadge> = {};
  for (const r of rows) if (!r.needsReview) out[badgeKey(r.kind, r.refId)] = r.status === "booked" ? "Booked" : "Not booked yet";
  return out;
}
export const badgeFor = (badges: Record<string, BookedBadge>, kind: "stay" | "activity", id: string): BookedBadge | undefined => badges[badgeKey(kind, id)];

/** The counted stay with its booking status and, once booked, the name of who booked it. */
export function finalStay(trip: Pick<TripState, "suggestions" | "selectedStayId">, rows: BookingRow[], members: Pick<MemberView, "id" | "name">[]): { stay: Stay; booked: boolean; bookedBy: string | null } | null {
  const stay = userStays(trip.suggestions.stays).find((s) => s.id === trip.selectedStayId);
  if (!stay) return null;
  const row = rows.find((r) => r.kind === "stay" && r.refId === stay.id && !r.needsReview);
  const booked = row?.status === "booked";
  return { stay, booked, bookedBy: booked ? members.find((m) => m.id === row?.bookedByMemberId)?.name ?? null : null };
}

const round = (n: number) => Math.round(n * 100) / 100;
/**
 * The viewer's own money only: share before flights, their flight part, what they paid and what is left (matches Payments).
 * `next` is the amount due now (every step dated up to 7 days ahead, minus what was paid) with the earliest unmet date;
 * when nothing falls in that window yet it is the next step, so it is never $0 while money is still owed.
 */
export function viewerShare(trip: TripState, me: Pick<MemberView, "id">, members: Pick<MemberView, "id" | "origin" | "covered">[], settings: PaymentSettings, payments: PaymentRow[], today = localToday()) {
  const total = memberShares(trip, members, settings)[me.id] ?? 0;
  const noFlights: TripState = { ...trip, input: { ...trip.input, origins: [], flights: [] } };
  const beforeFlights = memberShares(noFlights, members, { ...settings, fares: {} })[me.id] ?? 0;
  const paid = round(payments.filter((p) => p.memberId === me.id).reduce((sum, p) => sum + p.amount, 0));
  const left = round(Math.max(0, total - paid));
  const milestones = settings.milestones?.length ? settings.milestones : defaultMilestones(trip.input.checkIn, today);
  const due = left > 0.5 ? dueNow(total, paid, milestones, today) ?? nextDue(total, paid, milestones) : null;
  const next: { amount: number; dueDate: string | null } | null = due ? { amount: due.amount, dueDate: due.dueDate } : null;
  return { beforeFlights, flights: round(Math.max(0, total - beforeFlights)), total, paid, left, next };
}

/** Newest booking change, or null when nothing has a date. */
export function lastUpdated(bookings: { updatedAt?: string | undefined }[]): string | null {
  return bookings.reduce<string | null>((latest, b) => (b.updatedAt && (!latest || b.updatedAt > latest) ? b.updatedAt : latest), null);
}
