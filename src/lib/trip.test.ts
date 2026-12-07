import { describe, expect, it } from "vitest";
import { calcTotals, flightFormDates, nightsBetween, tripTypeLabel, type TripState } from "./trip";

describe("home flight dates", () => {
  const trip = { checkIn: "2026-12-10", checkOut: "2026-12-13" };
  it("enables dates only after at least one departure city is entered", () => {
    expect(flightFormDates([{ city: " " }, { city: "" }], trip, null, null).enabled).toBe(false);
    expect(flightFormDates([{ city: "" }, { city: "Atlanta" }], trip, null, null).enabled).toBe(true);
  });
  it("prefills departure from check-in and return from check-out", () => {
    expect(flightFormDates([{ city: "Atlanta" }], trip, null, null)).toMatchObject({ depart: "2026-12-10", ret: "2026-12-13" });
  });
  it("updates unedited dates when the trip dates change", () => {
    expect(flightFormDates([{ city: "Atlanta" }], { checkIn: "2026-12-11", checkOut: "2026-12-14" }, null, null)).toMatchObject({ depart: "2026-12-11", ret: "2026-12-14" });
  });
  it("preserves each manually edited date while the other still follows the trip", () => {
    const changed = { checkIn: "2026-12-11", checkOut: "2026-12-14" };
    expect(flightFormDates([{ city: "Atlanta" }], changed, "2026-12-09", null)).toMatchObject({ depart: "2026-12-09", ret: "2026-12-14" });
    expect(flightFormDates([{ city: "Atlanta" }], changed, null, "2026-12-15")).toMatchObject({ depart: "2026-12-11", ret: "2026-12-15" });
  });
  it("rejects a return before departure but permits same-day flights", () => {
    expect(flightFormDates([{ city: "Atlanta" }], trip, "2026-12-10", "2026-12-09").error).not.toBeNull();
    expect(flightFormDates([{ city: "Atlanta" }], trip, "2026-12-10", "2026-12-10").error).toBeNull();
  });
  it("does not validate hidden flight dates after all cities are removed", () => {
    expect(flightFormDates([{ city: "" }], trip, "2026-12-10", "2026-12-09").error).toBeNull();
  });
});

const base: TripState = {
  input: { destination: "Austin, TX", checkIn: "2026-11-06", checkOut: "2026-11-09", people: 5, vibe: "" },
  suggestions: {
    stays: [{ id: "s1", type: "airbnb", name: "A", neighborhood: "N", nightlyPrice: 500, whyItFits: "", sleeps: 8 }],
    activities: [
      { id: "a1", name: "BBQ", category: "food", costPerPerson: 40, description: "" },
      { id: "a2", name: "Boat", category: "outdoors", costPerPerson: 100, description: "" },
    ],
  },
  selectedStayId: "s1",
  selectedActivityIds: ["a1", "a2"],
  extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 },
  groomFree: false,
};

describe("cost calculator", () => {
  it("counts nights between dates", () => {
    expect(nightsBetween("2026-11-06", "2026-11-09")).toBe(3);
  });
  it("total = nightly x nights + activity costs x people", () => {
    expect(calcTotals(base).total).toBe(500 * 3 + 140 * 5);
  });
  it("per person splits evenly across everyone", () => {
    expect(calcTotals(base).perPerson).toBe(2200 / 5);
  });
  it("groom's share is split among the other guests", () => {
    expect(calcTotals({ ...base, groomFree: true }).perPerson).toBe(2200 / 4);
  });
  it("trips saved before trip types existed read as group trips", () => {
    expect(tripTypeLabel(undefined)).toBe("group trip");
    expect(tripTypeLabel("group")).toBe("group trip");
    expect(tripTypeLabel("bachelor")).toBe("bachelor/bachelorette trip");
  });
  it("trip type does not change the cost math", () => {
    expect(calcTotals({ ...base, input: { ...base.input, tripType: "couples" }, groomFree: true }).total).toBe(2200);
  });
  it("adds food and drinks per person per night plus transport per person", () => {
    const t = calcTotals({ ...base, extras: { foodPerPersonPerDay: 10, drinksPerPersonPerDay: 20, transportPerPerson: 30 } });
    expect(t.total).toBe(2200 + 10 * 3 * 5 + 20 * 3 * 5 + 30 * 5);
  });
});

import { placeActivity, removeFromItinerary, slotHours, tripDays, OVERLOAD_HOURS } from "./trip";

describe("itinerary", () => {
  const empty = { ...base, extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, selectedActivityIds: [] };
  it("activities on the itinerary count toward the total", () => {
    const t = calcTotals({ ...empty, itinerary: { "1:evening": ["a2"] } });
    expect(t.activities).toBe(100 * 5);
  });
  it("removing an activity from the itinerary drops its cost", () => {
    const it = removeFromItinerary({ "1:evening": ["a2"] }, "a2");
    expect(calcTotals({ ...empty, itinerary: it }).activities).toBe(0);
  });
  it("moving between days keeps the activity once", () => {
    const it = placeActivity({ "0:morning": ["a1", "a2"] }, "a1", "2:evening");
    expect(it).toEqual({ "0:morning": ["a2"], "2:evening": ["a1"] });
  });
  it("reorders within a slot", () => {
    expect(placeActivity({ "0:morning": ["a1", "a2"] }, "a2", "0:morning", 0)["0:morning"]).toEqual(["a2", "a1"]);
  });
  it("one day column per trip day, check-in through check-out", () => {
    expect(tripDays(base.input)).toEqual(["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"]);
  });
  it("a slot over 4 hours is overloaded", () => {
    const acts = [{ id: "x", name: "", category: "", costPerPerson: 0, description: "", durationHours: 3 }, { id: "y", name: "", category: "", costPerPerson: 0, description: "", durationHours: 2 }];
    expect(slotHours(["x", "y"], acts)).toBeGreaterThan(OVERLOAD_HOURS);
    expect(OVERLOAD_HOURS).toBe(4);
  });
});

import { activityLinks } from "./trip";
import { withGroupActivities, withoutGroupActivities } from "./group";
describe("activity links", () => {
  const input = { destination: "Austin, TX", checkIn: "2026-11-01", checkOut: "2026-11-03" };
  it("restaurants open a Google Maps search", () => {
    expect(activityLinks({ name: "Franklin BBQ", category: "Food", linkType: "venue" }, input)[0]!.href).toBe(
      "https://www.google.com/maps/search/?api=1&query=Franklin%20BBQ%20Austin%2C%20TX",
    );
  });
  it("events search with the trip dates", () => {
    expect(activityLinks({ name: "ACL Live", category: "Music", linkType: "event" }, input)[0]!.href).toContain(encodeURIComponent("2026-11-01 to 2026-11-03"));
  });
  it("experiences add a Tripadvisor backup", () => {
    expect(activityLinks({ name: "Private chef", category: "Experience", linkType: "experience" }, input).map((l) => l.label)).toEqual(["View details", "Tripadvisor"]);
  });
  it("an official site goes first with search as More reviews", () => {
    const l = activityLinks({ name: "Franklin BBQ", category: "Food", linkType: "venue", website: "https://franklinbbq.com" }, input);
    expect(l.map((x) => [x.label, x.icon])).toEqual([["View details", "web"], ["More reviews", "map"]]);
  });
  it("ignores links that aren't web URLs", () => {
    expect(activityLinks({ name: "X", category: "Food", website: "javascript:alert(1)" }, input)[0]!.icon).toBe("map");
  });
});

describe("group-suggested activities", () => {
  const base = {
    input: { destination: "Austin, TX", checkIn: "2026-11-01", checkOut: "2026-11-03", people: 4, vibe: "" },
    suggestions: { stays: [], activities: [] }, selectedStayId: null, selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false,
  };
  const sub = { id: "11111111-1111-1111-1111-111111111111", memberId: "m", suggestedBy: "Ana", name: "Hibachi", category: "Food", costPerPerson: 80, link: null, notes: "" };
  it("costs count only once placed on the itinerary", () => {
    const s = withGroupActivities(base, [sub]);
    expect(calcTotals(s).activities).toBe(0);
    expect(calcTotals({ ...s, itinerary: { "0:evening": [`u:${sub.id}`] } }).activities).toBe(320);
  });
  it("are stripped before the trip snapshot is saved", () => {
    expect(withoutGroupActivities(withGroupActivities(base, [sub])).suggestions.activities).toEqual([]);
  });
});

import { pickTripDate } from "./trip";
describe("trip date range picker", () => {
  it("first click sets check-in, second sets check-out", () => {
    expect(pickTripDate(pickTripDate({ from: "", to: "" }, "2026-12-12"), "2026-12-17")).toEqual({ from: "2026-12-12", to: "2026-12-17" });
  });
  it("a date before check-in becomes the new check-in and clears check-out", () => {
    expect(pickTripDate({ from: "2026-12-12", to: "2026-12-17" }, "2026-12-10")).toEqual({ from: "2026-12-10", to: "" });
  });
  it("requires at least one night", () => {
    expect(pickTripDate({ from: "2026-12-12", to: "" }, "2026-12-12")).toEqual({ from: "2026-12-12", to: "" });
  });
});
