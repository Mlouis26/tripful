import { describe, expect, it } from "vitest";
import { buildTripCalendar, escapeIcsText, foldIcsLine } from "./ics";
import { viewerFlight } from "./final-plan";
import type { SavedFlight } from "./flights";
import type { TripState } from "./trip";

const now = new Date("2026-12-26T15:00:00Z");
const austin: SavedFlight = { id: "f1", city: "Austin", status: "booked", travelers: 2,
  outbound: { date: "2027-01-12", airline: "Delta", flightNumber: "DL 123", departTime: "22:15", arriveTime: "01:05", arriveDate: "2027-01-13" },
  back: { date: "2027-01-14", airline: "Delta", departTime: "09:00", arriveTime: "11:30" } };
const boston: SavedFlight = { id: "f2", city: "Boston", status: "selected", travelers: 1, outbound: { date: "2027-01-12", airline: "JetBlue", flightNumber: "B6 77", departTime: "07:00", arriveTime: "10:00" } };
const trip = (): TripState => ({
  input: { destination: "Miami", checkIn: "2027-01-12", checkOut: "2027-01-14", people: 4, vibe: "Chill", flights: [austin, boston],
    origins: [{ city: "Austin", travelers: 2 }, { city: "Boston", travelers: 1 }],
    setPlans: [{ id: "p1", name: "Dinner; rooftop, late", day: "2027-01-13", start: "19:00", end: "01:00", endsNextDay: true, place: "Sky Bar\\Lounge" }] },
  suggestions: { stays: [{ id: "s1", source: "user", name: "Beach House", nightlyPrice: 400, url: "https://airbnb.com/rooms/1" }],
    activities: [{ id: "a1", name: "Kayak tour", category: "Outdoors", costPerPerson: 60, description: "" }] },
  selectedStayId: "s1", selectedActivityIds: [], itinerary: { "0:morning": ["a1"] },
  extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false,
});
const unfold = (ics: string) => ics.replace(/\r\n /g, "");
const build = (origin: string | null, t = trip()) => buildTripCalendar({ trip: t, stay: t.suggestions.stays[0], flight: viewerFlight(t.input, origin), now });

describe("calendar text", () => {
  it("escapes backslashes, semicolons, commas and line breaks", () => {
    expect(escapeIcsText("a\\b; c, d\ne\r\nf")).toBe("a\\\\b\\; c\\, d\\ne\\nf");
    const ics = unfold(build(null));
    expect(ics).toContain("SUMMARY:Dinner\\; rooftop\\, late");
    expect(ics).toContain("LOCATION:Sky Bar\\\\Lounge");
  });
  it("folds long lines at 75 bytes and unfolds back to the original", () => {
    const line = "SUMMARY:" + "A very long activity name ".repeat(10);
    const folded = foldIcsLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    expect(unfold(folded)).toBe(line);
    expect(foldIcsLine("SUMMARY:short")).toBe("SUMMARY:short");
  });
  it("never splits a multi-byte character when folding", () => {
    const line = "SUMMARY:" + "Café déjà vu 🎉 ".repeat(12);
    const folded = foldIcsLine(line);
    for (const p of folded.split("\r\n")) {
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
      expect(p).not.toContain("\uFFFD");
    }
    expect(unfold(folded)).toBe(line);
  });
  it("uses CRLF line ends and folds every line of the file", () => {
    const t = trip();
    t.suggestions.activities[0]!.name = "Sunset kayak tour through the mangroves with a guide, snacks and a long name";
    const ics = build("Austin", t);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const l of ics.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain("SUMMARY:Morning: Sunset kayak tour through the mangroves with a guide\\, snacks and a long name");
  });
});

describe("calendar dates", () => {
  const ics = unfold(build("Austin"));
  it("adds check-in and check-out as all-day events ending the next day", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270113\r\nSUMMARY:Check-in: Beach House\r\nURL:https://airbnb.com/rooms/1");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270114\r\nDTEND;VALUE=DATE:20270115\r\nSUMMARY:Check-out: Beach House");
  });
  it("puts each itinerary activity on its day without inventing a time", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270113\r\nSUMMARY:Morning: Kayak tour");
  });
  it("writes entered times as floating local times, with no timezone", () => {
    expect(ics).toContain("DTSTART:20270113T190000\r\nDTEND:20270114T010000\r\nSUMMARY:Dinner");
    expect(ics).not.toContain("TZID");
    expect(ics).not.toMatch(/DT(START|END)[^\r\n]*Z\r\n/);
  });
  it("uses the arrival date of an overnight flight", () => {
    expect(ics).toContain("DTSTART:20270112T221500\r\nDTEND:20270113T010500\r\nSUMMARY:Flight from Austin: Delta DL 123");
    expect(ics).toContain("DTSTART:20270114T090000\r\nDTEND:20270114T113000\r\nSUMMARY:Return flight to Austin: Delta");
  });
});

describe("only the viewer's own flight", () => {
  it("picks the flight for the viewer's departure city and no other", () => {
    expect(viewerFlight(trip().input, "Austin")?.id).toBe("f1");
    expect(viewerFlight(trip().input, "Boston")?.id).toBe("f2");
    expect(viewerFlight(trip().input, "Chicago")).toBeUndefined();
    expect(viewerFlight(trip().input, null)).toBeUndefined();
  });
  it("leaves other cities' flights out of the file", () => {
    const mine = build("Boston");
    expect(mine).toContain("JetBlue B6 77");
    expect(mine).not.toContain("Delta");
    expect(mine).not.toContain("Austin");
    const none = build(null);
    expect(none).not.toContain("Flight");
    expect(none).not.toMatch(/Delta|JetBlue/);
  });
});

describe("private fields", () => {
  it("never writes confirmation codes, passenger names, ID, phone numbers or prices", () => {
    const t = trip();
    const secret = { confirmationCode: "ZX9QKP", passengerName: "Jordan Privatename", passportNumber: "P44556677", phone: "(512) 555-0188" };
    const flight = { ...austin, ...secret, pricePerPerson: 987.65, outbound: { ...austin.outbound, ...secret } } as SavedFlight;
    const stay = { ...t.suggestions.stays[0]!, ...secret };
    Object.assign(t.suggestions.activities[0]!, secret);
    Object.assign(t.input.setPlans![0]!, secret);
    Object.assign(t.input, { guests: [{ name: "Sam Guestname", ...secret }] });
    const ics = buildTripCalendar({ trip: t, stay, flight, now });
    for (const v of [...Object.values(secret), "Sam Guestname", "987.65", "5550188", "400"]) expect(ics).not.toContain(v);
    expect(ics).toContain("Delta DL 123");
  });
});
