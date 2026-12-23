import { describe, expect, it } from "vitest";
import { costChanged, memberShares, nextDue, scheduleFor, statusOf } from "./payments";
import { defaultExtras, type TripState } from "./trip";

const trip: TripState = {
  input: { destination: "Austin, TX", checkIn: "2026-11-01", checkOut: "2026-11-02", people: 2, vibe: "", origins: [{ city: "Atlanta", travelers: 1 }, { city: "Chicago", travelers: 1 }] },
  suggestions: { stays: [], activities: [] },
  selectedStayId: null, selectedActivityIds: [], groomFree: false,
  extras: { ...defaultExtras, foodPerPersonPerDay: 100, drinksPerPersonPerDay: 0, transportPerPerson: 0 },
};
const members = [{ id: "a", origin: "Atlanta" }, { id: "b", origin: "Chicago" }];
const fares = { Atlanta: 200, Chicago: 400 };

describe("payments", () => {
  it("splits flights evenly across payers", () => {
    expect(memberShares(trip, members, { fares, flightSplit: "even" })).toEqual({ a: 400, b: 400 });
  });
  it("charges each person their own fare", () => {
    expect(memberShares(trip, members, { fares, flightSplit: "own" })).toEqual({ a: 300, b: 500 });
  });
  it("guest of honor owes nothing when the free share is on", () => {
    expect(memberShares({ ...trip, groomFree: true }, members, { fares, flightSplit: "even", honoreeId: "b" })).toEqual({ a: 800, b: 0 });
  });
  it("status is Unpaid / Partial / Paid", () => {
    expect([statusOf(100, 0), statusOf(100, 40), statusOf(100, 100)]).toEqual(["Unpaid", "Partial", "Paid"]);
  });
  it("25% deposit then remainder", () => {
    const ms = [{ id: "1", label: "Deposit", percent: 25, dueDate: "2026-10-01" }, { id: "2", label: "Rest", percent: 75, dueDate: "2026-10-02" }];
    expect(scheduleFor(400, ms).map((m) => m.amount)).toEqual([100, 300]);
    expect(nextDue(400, 100, ms)).toMatchObject({ amount: 300, dueDate: "2026-10-02" });
  });
  it("flags a changed share after a payment", () => {
    expect(costChanged(450, [{ id: "p", memberId: "a", amount: 100, method: "cash", note: "", owedAtRecord: 400, receivedAt: "2026-10-01" }])).toEqual({ was: 400, now: 450 });
  });
});

describe("who the organizer may credit", () => {
  const members = [{ id: "org", isOrganizer: true }, { id: "guest", isOrganizer: false }];
  it("never lets the organizer's own share be marked as received", async () => {
    const { canRecordPaymentFor } = await import("./payments");
    expect(canRecordPaymentFor(members[0]!)).toBe(false);
    expect(canRecordPaymentFor(members[1]!)).toBe(true);
  });
  it("only lets a guest who joined go free", async () => {
    const { canGoFree } = await import("./payments");
    expect(canGoFree("guest", members)).toBe(true);
    expect(canGoFree("org", members)).toBe(false);
    expect(canGoFree("stranger", members)).toBe(false);
    expect(canGoFree(null, members)).toBe(true);
  });
});

describe("covered guests in payments", () => {
  const trip = {
    input: { destination: "Austin, TX", checkIn: "2027-03-05", checkOut: "2027-03-07", people: 5, vibe: "" },
    suggestions: { stays: [{ id: "s1", name: "House", type: "airbnb", source: "user", nightlyPrice: 500, url: "https://www.airbnb.com/rooms/1" }], activities: [] },
    selectedStayId: "s1", selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false, covered: 1,
  } as unknown as Parameters<typeof memberShares>[0];
  it("charges covered guests nothing and everyone else the split share", () => {
    const shares = memberShares(trip, [{ id: "org" }, { id: "a" }, { id: "b", covered: true }], {});
    expect(shares).toEqual({ org: 250, a: 250, b: 0 });
  });
});
