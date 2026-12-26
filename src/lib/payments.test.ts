import { describe, expect, it } from "vitest";
import { costChanged, dueNow, firstName, groupReminder, memberShares, nextDue, nudgeList, paymentReminder, personalReminder, scheduleFor, statusOf } from "./payments";
import { smsLink } from "./guests";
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

describe("needs a nudge", () => {
  const ms = [
    { id: "m1", label: "Deposit", percent: 25, dueDate: "2026-12-01" },
    { id: "m2", label: "Second", percent: 25, dueDate: "2026-12-10" },
    { id: "m3", label: "Rest", percent: 50, dueDate: "2027-01-05" },
  ];
  const today = "2026-12-05";
  const person = (id: string, paid: number, extra: { isOrganizer?: boolean; covered?: boolean; owed?: number } = {}) =>
    ({ id, name: id, isOrganizer: false, owed: 400, paid, ...extra });

  it("adds up every step dated up to 7 days ahead, minus what was paid", () => {
    expect(dueNow(400, 0, ms, today)).toEqual({ amount: 200, dueDate: "2026-12-01", days: -4 });
    expect(dueNow(400, 60, ms, today)).toEqual({ amount: 140, dueDate: "2026-12-01", days: -4 });
    expect(dueNow(400, 100, ms, today)).toEqual({ amount: 100, dueDate: "2026-12-10", days: 5 });
    // Both dates have passed: the two steps are asked for together.
    expect(dueNow(400, 0, ms, "2026-12-20")).toEqual({ amount: 200, dueDate: "2026-12-01", days: -19 });
    // Day 7 counts, day 8 does not.
    expect(dueNow(400, 100, ms, "2026-12-03")).toMatchObject({ amount: 100, days: 7 });
    expect(dueNow(400, 100, ms, "2026-12-02")).toBeNull();
    expect(dueNow(400, 200, ms, today)).toBeNull();
    expect(dueNow(400, 400, ms, today)).toBeNull();
    expect(dueNow(400, 0, [], today)).toBeNull();
  });
  it("lists overdue guests first, then those due within 7 days, and nobody else", () => {
    const list = nudgeList([
      person("Soon", 100), person("Late", 0), person("Later", 200), person("Paid", 400),
      person("Organizer", 0, { isOrganizer: true }), person("Covered", 0, { covered: true }), person("Free", 0, { owed: 0 }),
    ], ms, today);
    expect(list.map((n) => [n.name, n.label])).toEqual([["Late", "Overdue 4 days"], ["Soon", "Due in 5 days"]]);
    expect(list[0]).toMatchObject({ balance: 400, amount: 200, dueDate: "2026-12-01" });
  });
  it("puts the longest overdue at the top and words single days and today", () => {
    const one = [{ id: "m", label: "All", percent: 100, dueDate: "2026-12-04" }];
    expect(nudgeList([person("A", 0)], one, "2026-12-05")[0]?.label).toBe("Overdue 1 day");
    expect(nudgeList([person("A", 0)], one, "2026-12-04")[0]?.label).toBe("Due today");
    expect(nudgeList([person("A", 0)], one, "2026-12-03")[0]?.label).toBe("Due in 1 day");
    const two = nudgeList([person("B", 100), person("A", 0)], ms, "2026-12-12");
    expect(two.map((n) => [n.name, n.days])).toEqual([["A", -11], ["B", -2]]);
  });
});

describe("reminder messages", () => {
  const s = { venmo: "@moise", cashapp: "$moise", zelle: "moise@example.com" };
  const url = "https://tripful.lovable.app/group/abc";
  it("writes a personal message with first name, amount due now, date, how to pay and the link", () => {
    expect(personalReminder({ name: "Sam  Lee", amount: 95, dueDate: "2027-01-10" }, "Austin", url, s)).toBe(
      "Hi Sam, a reminder for our Austin trip: $95.00 is due Jan 10.\nPay via Venmo @moise · Zelle moise@example.com · Cash App $moise\nTrip details: https://tripful.lovable.app/group/abc\nAmounts may change if plans change.",
    );
    expect(firstName("  ")).toBe("there");
  });
  it("leaves out the pay line when the organizer saved no details", () => {
    expect(personalReminder({ name: "Sam", amount: 95, dueDate: "2027-01-10" }, "Austin", url, {})).toBe(
      "Hi Sam, a reminder for our Austin trip: $95.00 is due Jan 10.\nTrip details: https://tripful.lovable.app/group/abc\nAmounts may change if plans change.",
    );
  });
  const rows = [{ name: "Sam Lee", balance: 300, due: { amount: 95, dueDate: "2027-01-10" } }];
  it("keeps the group reminder generic by default: no names, amounts or pay details", () => {
    const text = groupReminder("Austin", url, rows, s);
    expect(text).toBe("Friendly reminder: payments for our Austin trip are due soon. See your share and how to pay here: https://tripful.lovable.app/group/abc");
    expect(text).not.toMatch(/Sam|\$|moise/);
  });
  it("includes names and amounts only when asked, in the earlier style plus the link", () => {
    expect(groupReminder("Austin", url, rows, s, true)).toBe(`${paymentReminder("Austin", rows, s)}\nTrip details: ${url}`);
    expect(groupReminder("Austin", url, rows, s, true)).toContain("• Sam Lee: $300.00 left — $95.00 due Jan 10");
  });
  it("encodes the message into a text link for the organizer's own phone", () => {
    const text = personalReminder({ name: "Sam", amount: 95, dueDate: "2027-01-10" }, "Austin & Co", url, s);
    const link = smsLink("+15125550100", text);
    expect(link.startsWith("sms:+15125550100?&body=")).toBe(true);
    const body = link.slice("sms:+15125550100?&body=".length);
    expect(body).not.toMatch(/[\s&$@:?#]/);
    expect(body).toContain("%0A");
    expect(decodeURIComponent(body)).toBe(text);
  });
});
