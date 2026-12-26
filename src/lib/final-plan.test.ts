import { describe, expect, it } from "vitest";
import { badgeFor, bookedBadges, finalStay, lastUpdated, viewerShare } from "./final-plan";
import type { BookingRow } from "./bookings";
import type { PaymentRow } from "./payments";
import type { TripState } from "./trip";

const org = "10000000-0000-4000-8000-000000000001";
const sam = "10000000-0000-4000-8000-000000000002";
const kim = "10000000-0000-4000-8000-000000000003";
const members = [
  { id: org, name: "Olivia", isOrganizer: true, votedPollIds: [], origin: "Austin", covered: false },
  { id: sam, name: "Sam", isOrganizer: false, votedPollIds: [], origin: "Boston", covered: false },
  { id: kim, name: "Kim", isOrganizer: false, votedPollIds: [], origin: null, covered: true },
];
const trip = (): TripState => ({
  input: { destination: "Miami", checkIn: "2027-01-12", checkOut: "2027-01-14", people: 3, vibe: "Chill", origins: [{ city: "Austin", travelers: 1 }, { city: "Boston", travelers: 1 }] },
  suggestions: { stays: [{ id: "s1", source: "user", name: "Beach House", nightlyPrice: 500, bedrooms: 3, beds: 4, url: "https://airbnb.com/rooms/1" }], activities: [] },
  selectedStayId: "s1", selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false, covered: 1,
});
const row = (patch: Partial<BookingRow> = {}): BookingRow => ({ kind: "stay", refId: "s1", label: "Beach House", status: "booked", bookedByMemberId: sam, bookBy: null, pricePerPerson: null, priceApproved: false, needsReview: false, ...patch });
const pay = (memberId: string, amount: number): PaymentRow => ({ id: `${memberId}-${amount}`, memberId, amount, method: "venmo", note: "", owedAtRecord: 0, receivedAt: "2026-12-20" });

describe("booking badges", () => {
  it("marks each checklist row Booked or Not booked yet and skips rows needing review", () => {
    const badges = bookedBadges([row(), row({ kind: "activity", refId: "a1", status: "not_booked" }), row({ kind: "activity", refId: "a2", needsReview: true })]);
    expect(badgeFor(badges, "stay", "s1")).toBe("Booked");
    expect(badgeFor(badges, "activity", "a1")).toBe("Not booked yet");
    expect(badgeFor(badges, "activity", "a2")).toBeUndefined();
    expect(badgeFor(badges, "activity", "s1")).toBeUndefined();
  });
});

describe("final stay", () => {
  it("names who booked the stay only once it is booked", () => {
    expect(finalStay(trip(), [row()], members)).toMatchObject({ stay: { name: "Beach House", bedrooms: 3, beds: 4 }, booked: true, bookedBy: "Sam" });
    expect(finalStay(trip(), [row({ status: "not_booked" })], members)).toMatchObject({ booked: false, bookedBy: null });
    expect(finalStay(trip(), [], members)).toMatchObject({ booked: false, bookedBy: null });
    expect(finalStay({ ...trip(), selectedStayId: null }, [], members)).toBeNull();
  });
});

describe("viewer's share", () => {
  // $1,000 stay for 3 people with 1 covered: $500 for each of the 2 payers.
  it("shows the share before flights, what was paid and what is left, for the viewer only", () => {
    const share = viewerShare(trip(), { id: sam }, members, {}, [pay(sam, 150), pay(sam, 50), pay(org, 999)], "2026-12-01");
    expect(share).toMatchObject({ beforeFlights: 500, flights: 0, total: 500, paid: 200, left: 300 });
  });
  it("keeps flights out of the before-flights figure but in what is left, matching Payments", () => {
    const share = viewerShare(trip(), { id: sam }, members, { flightSplit: "own", fares: { Boston: 320, Austin: 100 } }, [pay(sam, 200)], "2026-12-01");
    expect(share).toMatchObject({ beforeFlights: 500, flights: 320, total: 820, paid: 200, left: 620 });
  });
  it("gives a covered guest a $0 share and never a negative balance", () => {
    expect(viewerShare(trip(), { id: kim }, members, {}, [])).toMatchObject({ beforeFlights: 0, total: 0, left: 0 });
    expect(viewerShare(trip(), { id: sam }, members, {}, [pay(sam, 900)]).left).toBe(0);
  });
});

describe("next payment on the share card", () => {
  const ms = [
    { id: "m1", label: "Deposit", percent: 25, dueDate: "2026-12-01" },
    { id: "m2", label: "Second", percent: 25, dueDate: "2026-12-10" },
    { id: "m3", label: "Rest", percent: 50, dueDate: "2027-01-05" },
  ];
  const next = (paid: number, today: string) => viewerShare(trip(), { id: sam }, members, { milestones: ms }, paid ? [pay(sam, paid)] : [], today).next;
  it("is everything due so far minus what was paid, dated by the earliest unmet step", () => {
    // $500 share: $125 was due Dec 1 and $125 is due Dec 10 (within 7 days of Dec 5).
    expect(next(0, "2026-12-05")).toEqual({ amount: 250, dueDate: "2026-12-01" });
    expect(next(100, "2026-12-05")).toEqual({ amount: 150, dueDate: "2026-12-01" });
    expect(next(125, "2026-12-05")).toEqual({ amount: 125, dueDate: "2026-12-10" });
  });
  it("falls back to the next step when nothing is due within 7 days, so it is never $0", () => {
    expect(next(250, "2026-12-05")).toEqual({ amount: 250, dueDate: "2027-01-05" });
    expect(next(0, "2026-11-01")).toEqual({ amount: 125, dueDate: "2026-12-01" });
  });
  it("is nothing once the share is paid, and for a covered guest", () => {
    expect(next(500, "2026-12-05")).toBeNull();
    expect(viewerShare(trip(), { id: kim }, members, { milestones: ms }, [], "2026-12-05").next).toBeNull();
  });
  it("uses only the viewer's own payments", () => {
    expect(viewerShare(trip(), { id: sam }, members, { milestones: ms }, [pay(org, 400)], "2026-12-05").next).toEqual({ amount: 250, dueDate: "2026-12-01" });
  });
});

describe("last updated", () => {
  it("is the newest booking change, or nothing", () => {
    expect(lastUpdated([{ updatedAt: "2026-12-20T10:00:00Z" }, { updatedAt: "2026-12-24T09:00:00Z" }, {}])).toBe("2026-12-24T09:00:00Z");
    expect(lastUpdated([{}])).toBeNull();
    expect(lastUpdated([])).toBeNull();
  });
});
