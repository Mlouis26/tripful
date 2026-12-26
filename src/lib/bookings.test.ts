import { describe, expect, it } from "vitest";
import { applyBookings, awaitingPriceApproval, bookingRows, bookingSaveSchema, bookingSummary, canEditBooking, canSaveBooking, needsBookingPrice, type BookingRow } from "./bookings";
import { calcTotals, type TripState } from "./trip";
import { costChanged, memberShares } from "./payments";

const org = "10000000-0000-4000-8000-000000000001";
const sam = "10000000-0000-4000-8000-000000000002";
const other = "10000000-0000-4000-8000-000000000003";
const groupId = "20000000-0000-4000-8000-000000000001";
const trip = (): TripState => ({
  input: { destination: "Austin", checkIn: "2027-01-12", checkOut: "2027-01-14", people: 5, vibe: "Chill" },
  suggestions: { stays: [{ id: "s1", source: "user", type: "airbnb", name: "House", nightlyPrice: 500, bedrooms: 3, beds: 5, url: "https://airbnb.com/rooms/123" }],
    activities: [{ id: "a1", name: "Dinner", category: "Food", costPerPerson: 80, groupTotal: 400, description: "" }] },
  selectedStayId: "s1", selectedActivityIds: ["a1"], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false, covered: 1,
});
const row = (patch: Partial<BookingRow> = {}): BookingRow => ({ kind: "stay", refId: "s1", label: "House", status: "booked", bookedByMemberId: org, bookBy: null, pricePerPerson: 240, priceApproved: true, needsReview: false, ...patch });
const polls = [{ kind: "stay" as const, refId: "s1", label: "House", locked: true }, { kind: "activity" as const, refId: "a1", label: "Dinner", locked: true }];

describe("booked price replacement", () => {
  it("replaces a stay total using the full headcount, then splits among payers", () => {
    const original = trip();
    const changed = applyBookings(original, [row()]);
    expect(calcTotals(original).lodging).toBe(1000);
    expect(calcTotals(changed).lodging).toBe(1200);
    expect(calcTotals(changed).perPerson).toBe(400);
    expect(original.suggestions.stays[0]?.totalPrice).toBeUndefined();
  });
  it("replaces an activity's group-total estimate with its real per-person price", () => {
    const changed = applyBookings(trip(), [row({ kind: "activity", refId: "a1", pricePerPerson: 100 })]);
    expect(calcTotals(changed).activities).toBe(500);
    expect(calcTotals(changed).perPerson).toBe(375);
    expect(changed.suggestions.activities[0]?.groupTotal).toBeUndefined();
  });
  it("keeps estimates and asks for the price when booked without one", () => {
    const missing = row({ pricePerPerson: null });
    expect(calcTotals(applyBookings(trip(), [missing])).total).toBe(1400);
    expect(needsBookingPrice(missing)).toBe(true);
  });
  it("does not swap an unbooked row, even if it has an earlier price", () => {
    const unbooked = row({ status: "not_booked" });
    expect(calcTotals(applyBookings(trip(), [unbooked])).total).toBe(1400);
    expect(needsBookingPrice(unbooked)).toBe(false);
  });
  it("allows a genuine zero price", () => {
    expect(calcTotals(applyBookings(trip(), [row({ pricePerPerson: 0 })])).lodging).toBe(0);
  });
  it("keeps the estimate for everyone until the organizer approves a member's price", () => {
    const pending = row({ bookedByMemberId: sam, pricePerPerson: 1, priceApproved: false });
    expect(awaitingPriceApproval(pending)).toBe(true);
    expect(calcTotals(applyBookings(trip(), [pending])).total).toBe(1400);
    expect(bookingSummary(trip(), [pending])).toMatchObject({ booked: 1, current: 350, difference: 0, higher: false });
    const shares = memberShares(applyBookings(trip(), [pending]), [{ id: org }, { id: sam }, { id: other, covered: true }], {});
    expect(shares[org]).toBe(350); expect(shares[sam]).toBe(350);
    expect(awaitingPriceApproval(row({ bookedByMemberId: sam }))).toBe(false);
    expect(bookingRows(polls, [], org)[0]?.priceApproved).toBe(false);
  });
  it("feeds updated prices into payment shares and preserves covered guests", () => {
    const shares = memberShares(applyBookings(trip(), [row()]), [{ id: org }, { id: sam }, { id: other, covered: true }], {});
    expect(shares[org]).toBe(400); expect(shares[sam]).toBe(400); expect(shares[other]).toBe(0);
  });
});
describe("progress, totals and cost changes", () => {
  it("counts booked flights and rows, but not selected flights", () => {
    const state = trip();
    state.input.flights = [{ id: "f1", city: "ATL", status: "booked", travelers: 2, pricePerPerson: 200, outbound: { date: "2027-01-12", airline: "Delta", departTime: "08:00", arriveTime: "10:00" } },
      { id: "f2", city: "NYC", status: "selected", travelers: 3, outbound: { date: "2027-01-12", airline: "Delta", departTime: "08:00", arriveTime: "10:00" } }];
    const summary = bookingSummary(state, [row(), row({ kind: "activity", refId: "a1", status: "not_booked" })]);
    expect(summary).toEqual({ booked: 2, count: 4, estimated: 350, current: 400, difference: 50, higher: true });
  });
  it("raises the higher-than-estimate flag only for an increase", () => {
    expect(bookingSummary(trip(), [row()]).higher).toBe(true);
    expect(bookingSummary(trip(), [row({ pricePerPerson: 200 })]).higher).toBe(false);
    expect(bookingSummary(trip(), [row({ pricePerPerson: 180 })]).higher).toBe(false);
  });
  it("retains the existing recorded-payment cost-change comparison", () => {
    const updated = bookingSummary(trip(), [row()]);
    expect(costChanged(updated.current, [{ id: "p", memberId: sam, amount: 100, method: "cash", note: "", owedAtRecord: 350, receivedAt: "2026-12-25" }])).toEqual({ was: 350, now: 400 });
  });
});
describe("booking permissions", () => {
  const assigned = row({ bookedByMemberId: sam });
  it("lets the organizer edit and reassign any active row", () => {
    expect(canSaveBooking({ id: org, isOrganizer: true }, assigned, true, other)).toBe(true);
  });
  it("lets only the assigned member edit, but not reassign", () => {
    expect(canEditBooking({ id: sam, isOrganizer: false }, assigned, true)).toBe(true);
    expect(canSaveBooking({ id: sam, isOrganizer: false }, assigned, true, sam)).toBe(true);
    expect(canSaveBooking({ id: sam, isOrganizer: false }, assigned, true, other)).toBe(false);
    expect(canEditBooking({ id: other, isOrganizer: false }, assigned, true)).toBe(false);
    expect(canEditBooking(null, assigned, true)).toBe(false);
  });
  it("requires locked results and an active pick even for the organizer", () => {
    expect(canEditBooking({ id: org, isOrganizer: true }, assigned, false)).toBe(false);
    expect(canEditBooking({ id: org, isOrganizer: true }, { ...assigned, needsReview: true }, true)).toBe(false);
  });
});
describe("preserved rows and safe inputs", () => {
  it("defaults unsaved locked rows to the organizer", () => {
    expect(bookingRows(polls, [], org)).toHaveLength(2);
    expect(bookingRows(polls, [], org)[0]).toMatchObject({ status: "not_booked", bookedByMemberId: org });
  });
  it("keeps an unlocked row as needs review without counting or changing totals", () => {
    const rows = bookingRows(polls.map((p) => ({ ...p, locked: false })), [row()], org);
    expect(rows).toHaveLength(1); expect(rows[0]?.needsReview).toBe(true);
    expect(bookingSummary(trip(), rows)).toMatchObject({ booked: 0, count: 0, current: 350, difference: 0 });
    expect(bookingRows(polls, rows, org)[0]).toMatchObject({ needsReview: false, status: "booked", pricePerPerson: 240 });
  });
  it("strips confirmation codes, passenger names and IDs from a save", () => {
    const parsed = bookingSaveSchema.parse({ groupId, memberId: org, token: "a-test-member-token", ...row(), confirmationCode: "PRIVATE", passengerNames: ["PRIVATE"], passportId: "PRIVATE" });
    expect(parsed).toEqual({ groupId, memberId: org, token: "a-test-member-token", kind: "stay", refId: "s1", status: "booked", bookedByMemberId: org, bookBy: null, pricePerPerson: 240 });
  });
  it("rejects invalid dates and negative prices", () => {
    const input = { groupId, memberId: org, token: "a-test-member-token", ...row() };
    expect(bookingSaveSchema.safeParse({ ...input, bookBy: "2027-02-30" }).success).toBe(false);
    expect(bookingSaveSchema.safeParse({ ...input, pricePerPerson: -1 }).success).toBe(false);
  });
});
