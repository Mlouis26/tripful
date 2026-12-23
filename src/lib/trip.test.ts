import { describe, expect, it } from "vitest";
import { buildListing, buildSetPlan, calcTotals, emptySetPlanForm, setPlanSlots, setPlanTime, setPlansContext, splitSetPlans, surpriseTripInput, type SetPlan, defaultMaxNightly, stayCost, staySearchLinks, userStays, flightFormDates, listingPricePreview, nightsBetween, tripTypeLabel, type TripState } from "./trip";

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
    stays: [{ id: "s1", source: "user", name: "A", nightlyPrice: 500, bedrooms: 4, beds: 8, url: "https://www.airbnb.com/rooms/1" }],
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

import { withGroupActivities, withoutGroupActivities } from "./group";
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
  it("first click sets check-in, second later click sets check-out", () => {
    expect(pickTripDate(pickTripDate({ from: "", to: "" }, "2026-12-12"), "2026-12-17")).toEqual({ from: "2026-12-12", to: "2026-12-17" });
  });
  it("an earlier date while awaiting return becomes the new check-in", () => {
    expect(pickTripDate({ from: "2026-12-12", to: "" }, "2026-12-10")).toEqual({ from: "2026-12-10", to: "" });
  });
  it("any click on a complete range starts a new selection", () => {
    expect(pickTripDate({ from: "2026-12-12", to: "2026-12-17" }, "2026-12-20")).toEqual({ from: "2026-12-20", to: "" });
    expect(pickTripDate({ from: "2026-12-12", to: "2026-12-17" }, "2026-12-10")).toEqual({ from: "2026-12-10", to: "" });
  });
  it("clicking the same check-in day keeps awaiting a return date", () => {
    expect(pickTripDate({ from: "2026-12-12", to: "" }, "2026-12-12")).toEqual({ from: "2026-12-12", to: "" });
  });
});

describe("stays", () => {
  const form = { url: "https://www.airbnb.com/rooms/123", name: "Lake house", price: "450", priceType: "night" as const, bedrooms: "4", beds: "6" };
  it("never shows or counts an AI-suggested stay from an older trip", () => {
    const old = { id: "s0", type: "airbnb" as const, name: "Invented", neighborhood: "N", nightlyPrice: 900, whyItFits: "", sleeps: 8 };
    const state = { ...base, suggestions: { ...base.suggestions, stays: [old] }, selectedStayId: "s0" };
    expect(userStays(state.suggestions.stays)).toEqual([]);
    expect(calcTotals(state).lodging).toBe(0);
  });
  it("uses the chosen listing's nightly price in the total and per-person split", () => {
    const r = buildListing(form, 3, "u1");
    if (!r.ok) throw new Error(r.error);
    const t = calcTotals({ ...base, suggestions: { stays: [r.stay], activities: [] }, selectedStayId: "u1", selectedActivityIds: [] });
    expect(t.lodging).toBe(1350);
    expect(t.perPerson).toBe(270);
  });
  it("uses a listing's total price as entered", () => {
    const r = buildListing({ ...form, price: "2000", priceType: "total" }, 3, "u2");
    if (!r.ok) throw new Error(r.error);
    expect(stayCost(r.stay, 3)).toBe(2000);
    expect(r.stay.nightlyPrice).toBe(667);
  });
  it("previews nightly and whole-stay prices with the trip's nights and people", () => {
    expect(listingPricePreview(form, 3, 5)).toBe("About $1,350 for 3 nights, $270 per person");
    expect(listingPricePreview({ ...form, price: "2000", priceType: "total" }, 3, 5)).toBe("About $2,000 for 3 nights, $400 per person");
    expect(listingPricePreview({ ...form, price: "" }, 3, 5)).toBeNull();
  });
  it("rejects a listing without a real link, name, price, bedrooms or beds", () => {
    expect(buildListing({ ...form, url: "airbnb" }, 3, "x").ok).toBe(false);
    expect(buildListing({ ...form, url: "javascript:alert(1)" }, 3, "x").ok).toBe(false);
    expect(buildListing({ ...form, name: " " }, 3, "x").ok).toBe(false);
    expect(buildListing({ ...form, price: "0" }, 3, "x").ok).toBe(false);
    expect(buildListing({ ...form, bedrooms: "" }, 3, "x").ok).toBe(false);
    expect(buildListing({ ...form, beds: "0" }, 3, "x").ok).toBe(false);
  });
  it("prefills Airbnb, Vrbo and Booking.com searches with destination, dates, guests and max nightly price", () => {
    const [a, v, b] = staySearchLinks(base.input, 400).map((l) => new URL(l.href));
    expect(a!.pathname).toContain("Austin%2C%20TX");
    expect(Object.fromEntries(a!.searchParams)).toEqual({ checkin: "2026-11-06", checkout: "2026-11-09", adults: "5", price_max: "400" });
    expect(v!.hostname).toBe("www.vrbo.com");
    expect(v!.searchParams.get("destination")).toBe("Austin, TX");
    expect(v!.searchParams.get("startDate")).toBe("2026-11-06");
    expect(v!.searchParams.get("endDate")).toBe("2026-11-09");
    expect(v!.searchParams.get("adults")).toBe("5");
    expect(v!.searchParams.getAll("price")).toEqual(["0", "400"]);
    expect(b!.searchParams.get("ss")).toBe("Austin, TX");
    expect(b!.searchParams.get("checkin")).toBe("2026-11-06");
    expect(b!.searchParams.get("group_adults")).toBe("5");
    expect(b!.searchParams.get("nflt")).toBe("price=USD-min-400-1");
  });
  it("leaves the price filter out when there is no cap and follows the lodging choice", () => {
    expect(staySearchLinks(base.input, null)[0]!.href).not.toContain("price_max");
    expect(staySearchLinks({ ...base.input, lodging: "hotel" }).map((l) => l.site)).toEqual(["Booking.com"]);
    expect(staySearchLinks({ ...base.input, lodging: "airbnb" }).map((l) => l.site)).toEqual(["Airbnb", "Vrbo"]);
    expect(defaultMaxNightly({ ...base.input, budget: 1500 })).toBe(1000);
    expect(defaultMaxNightly(base.input)).toBeNull();
  });
});

describe("set plans", () => {
  const input = { destination: "Austin, TX", checkIn: "2027-01-13", checkOut: "2027-01-16", people: 4, vibe: "" };
  const days = tripDays(input);
  const form = { ...emptySetPlanForm("2027-01-14"), name: " Music festival ", start: "14:00", end: "23:00" };
  const festival: SetPlan = { id: "p1", name: "Music festival", day: "2027-01-14", start: "14:00", end: "23:00", place: "Zilker Park", costPerPerson: 120 };
  const dinner: SetPlan = { id: "p2", name: "Dinner booking", day: "2027-01-15", start: "19:00", end: "21:00" };

  it("needs a name, a day inside the trip, and both times", () => {
    expect(buildSetPlan({ ...form, name: " " }, days, "x").ok).toBe(false);
    expect(buildSetPlan({ ...form, day: "2027-01-20" }, days, "x").ok).toBe(false);
    expect(buildSetPlan({ ...form, day: "" }, days, "x").ok).toBe(false);
    expect(buildSetPlan({ ...form, start: "" }, days, "x").ok).toBe(false);
    expect(buildSetPlan({ ...form, end: "" }, days, "x").ok).toBe(false);
    expect(buildSetPlan(form, days, "x")).toEqual({ ok: true, plan: { id: "x", name: "Music festival", day: "2027-01-14", start: "14:00", end: "23:00" } });
  });
  it("uses separate messages for a missing start and a missing end", () => {
    expect(buildSetPlan({ ...form, start: "" }, days, "x")).toEqual({ ok: false, error: "Choose when it starts." });
    expect(buildSetPlan({ ...form, end: "" }, days, "x")).toEqual({ ok: false, error: "Choose when it ends." });
  });
  it("keeps optional place and cost only when given", () => {
    expect(buildSetPlan({ ...form, place: "Zilker Park", cost: "120" }, days, "x")).toMatchObject({ ok: true, plan: { place: "Zilker Park", costPerPerson: 120 } });
    expect(buildSetPlan({ ...form, cost: "-5" }, days, "x").ok).toBe(false);
  });
  it("automatically detects an end after midnight and ignores the legacy form flag", () => {
    expect(buildSetPlan({ ...form, start: "20:00", end: "01:00" }, days, "x")).toMatchObject({ ok: true, plan: { start: "20:00", end: "01:00", endsNextDay: true } });
    expect(buildSetPlan({ ...form, start: "20:00", end: "01:00", endsNextDay: true }, days, "x")).toMatchObject({ ok: true, plan: { endsNextDay: true } });
    expect(buildSetPlan({ ...form, start: "20:00", end: "22:00", endsNextDay: true }, days, "x")).toEqual({ ok: true, plan: { id: "x", name: "Music festival", day: "2027-01-14", start: "20:00", end: "22:00" } });
  });
  it("rejects equal start and end times with a clear message", () => {
    expect(buildSetPlan({ ...form, start: "20:00", end: "20:00" }, days, "x")).toEqual({ ok: false, error: "Start and end times must be different." });
  });
  it("a 2 PM to 11 PM plan blocks the afternoon and the evening of its day only", () => {
    expect(Object.keys(setPlanSlots({ ...input, setPlans: [festival] })).sort()).toEqual(["1:afternoon", "1:evening"]);
  });
  it("lists plans in a slot in time order", () => {
    const drinks: SetPlan = { id: "p3", name: "Drinks", day: "2027-01-15", start: "17:30", end: "18:30" };
    expect(setPlanSlots({ ...input, setPlans: [dinner, drinks] })["2:evening"]?.map((x) => x.plan.name)).toEqual(["Drinks", "Dinner booking"]);
  });
  it("a late night that ends by 5 AM stays in that evening; a longer one blocks the next morning", () => {
    const late = { ...dinner, start: "22:00", end: "02:00", endsNextDay: true };
    expect(Object.keys(setPlanSlots({ ...input, setPlans: [late] }))).toEqual(["2:evening"]);
    expect(Object.keys(setPlanSlots({ ...input, setPlans: [{ ...late, end: "09:00" }] })).sort()).toEqual(["2:evening", "3:morning"]);
  });
  it("adds the cost per person to the total and the per-person split", () => {
    const state: TripState = { input: { ...input, setPlans: [festival, dinner] }, suggestions: { stays: [], activities: [] }, selectedStayId: null, selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false };
    const t = calcTotals(state);
    expect(t.setPlans).toBe(480);
    expect(t.total).toBe(480);
    expect(t.perPerson).toBe(120);
  });
  it("keeps a plan left outside changed trip dates, flagged and not counted", () => {
    const moved = { ...input, checkIn: "2027-02-01", checkOut: "2027-02-04", setPlans: [festival] };
    expect(splitSetPlans(moved)).toEqual({ active: [], outside: [festival] });
    expect(setPlanSlots(moved)).toEqual({});
    expect(setPlansContext(moved)).toBe("");
  });
  it("tells the AI the plan's own details and to plan around it without inventing anything", () => {
    const text = setPlansContext({ ...input, setPlans: [festival] });
    expect(text).toContain('"Music festival" on 2027-01-14 (day 2 of the trip), 14:00 to 23:00, at "Zilker Park", $120 per person');
    expect(text).toContain("do not suggest anything that overlaps their times");
    expect(text).toContain("never invent");
    expect(setPlansContext(input)).toBe("");
  });
  it("Skip, surprise me keeps set plans", () => {
    expect(surpriseTripInput({ ...input, interests: ["Food"], setPlans: [festival] }).setPlans).toEqual([festival]);
  });
  it("shows times the way people read them", () => {
    expect(setPlanTime(festival)).toBe("2 PM – 11 PM");
    expect(setPlanTime({ start: "19:30", end: "01:00", endsNextDay: true })).toBe("7:30 PM – 1 AM (next day)");
  });
});

describe("covered guests in the cost split", () => {
  const base = {
    input: { destination: "Austin, TX", checkIn: "2027-03-05", checkOut: "2027-03-07", people: 5, vibe: "" },
    suggestions: { stays: [{ id: "s1", name: "House", type: "airbnb" as const, source: "user" as const, nightlyPrice: 500, url: "https://www.airbnb.com/rooms/1" }], activities: [] },
    selectedStayId: "s1", selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false,
  } as unknown as Parameters<typeof calcTotals>[0];
  it("splits $1,000 between 5 people with 1 covered as $250 each", () => {
    const t = calcTotals({ ...base, covered: 1 });
    expect(t.total).toBe(1000);
    expect(t.payers).toBe(4);
    expect(t.perPerson).toBe(250);
  });
  it("splits between everyone when the guest list covers nobody, even if the old switch was on", () => {
    expect(calcTotals({ ...base, covered: 0, groomFree: true }).perPerson).toBe(200);
  });
  it("keeps the one-person-free switch for trips without a guest list", () => {
    expect(calcTotals({ ...base, groomFree: true }).perPerson).toBe(250);
    expect(calcTotals(base).perPerson).toBe(200);
  });
});
