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
