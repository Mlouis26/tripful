import { describe, expect, it } from "vitest";
import {
  buildFlight, emptyFlightForm, flightFares, flightRows, flightToForm, flightTotals, flightsContext, flightsOutsideTrip, upsertFlight,
  type FlightForm, type SavedFlight,
} from "./flights";
import { defaultExtras, describeTrip, surpriseTripInput, type TripInput, type TripState } from "./trip";
import { flightTotal, memberShares } from "./payments";
import { draftSchema, type DraftSnapshot } from "./persistence";
import { planningChecklist } from "./onboarding";

const input: TripInput = {
  destination: "Austin, TX", checkIn: "2027-01-13", checkOut: "2027-01-16", people: 4, vibe: "",
  origins: [{ city: "ATL", travelers: 3 }, { city: "NYC", travelers: 1 }],
};
const meta = { id: "fl1", city: "ATL", status: "booked" as const };
const filled = (patch: Partial<FlightForm> = {}): FlightForm => ({
  outbound: { date: "2027-01-13", airline: " Delta ", flightNumber: "dl 1234", departTime: "08:00", arriveTime: "10:15", arriveDate: "" },
  back: { date: "2027-01-16", airline: "Delta", flightNumber: "", departTime: "18:00", arriveTime: "21:30", arriveDate: "" },
  price: "320", travelers: "3", ...patch,
});
const saved = (patch: Partial<SavedFlight> = {}): SavedFlight => {
  const r = buildFlight(filled(), meta);
  if (!r.ok) throw new Error("fixture");
  return { ...r.flight, ...patch };
};
const state = (i: TripInput): TripState => ({ input: i, suggestions: { stays: [], activities: [] }, selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false });

describe("flight form", () => {
  it("starts on the trip's flight dates with the city's traveler count and nothing else filled in", () => {
    const f = emptyFlightForm({ ...input, departDate: "2027-01-12" }, 3);
    expect(f.outbound).toEqual({ date: "2027-01-12", airline: "", flightNumber: "", departTime: "", arriveTime: "", arriveDate: "" });
    expect(f.back.date).toBe("2027-01-16");
    expect(f.travelers).toBe("3");
    expect(f.price).toBe("");
  });

  it("saves a booked flight with tidy text and no made-up fields", () => {
    const r = buildFlight(filled(), meta);
    expect(r).toEqual({ ok: true, flight: {
      id: "fl1", city: "ATL", status: "booked", travelers: 3, pricePerPerson: 320,
      outbound: { date: "2027-01-13", airline: "Delta", flightNumber: "DL 1234", departTime: "08:00", arriveTime: "10:15" },
      back: { date: "2027-01-16", airline: "Delta", departTime: "18:00", arriveTime: "21:30" },
    } });
  });

  it("keeps the price blank when none is given", () => {
    const r = buildFlight(filled({ price: "  " }), { ...meta, status: "selected" });
    expect(r.ok && r.flight.pricePerPerson).toBeUndefined();
    expect(r.ok && r.flight.status).toBe("selected");
  });

  it("rejects a price that is not a number, with its own message", () => {
    for (const price of ["abc", "12x", "-5", "1e3"]) {
      const r = buildFlight(filled({ price }), meta);
      expect(r).toEqual({ ok: false, errors: { price: "Enter the price as a number, or leave it blank." } });
    }
    expect(buildFlight(filled({ price: "$1,250.50" }), meta)).toMatchObject({ ok: true, flight: { pricePerPerson: 1250.5 } });
  });

  it("requires arrival after departure on the same date", () => {
    const sameDay = filled();
    sameDay.outbound = { ...sameDay.outbound, departTime: "22:00", arriveTime: "01:00" };
    expect(buildFlight(sameDay, meta)).toEqual({ ok: false, errors: { "outbound.arriveTime": "Arrival must be after departure. If it lands on another date, set the arrival date." } });
    sameDay.outbound = { ...sameDay.outbound, arriveTime: "22:00" };
    expect(buildFlight(sameDay, meta).ok).toBe(false);
    sameDay.outbound = { ...sameDay.outbound, arriveTime: "01:00", arriveDate: "2027-01-13" };
    expect(buildFlight(sameDay, meta).ok).toBe(false);
  });

  it("allows an earlier arrival time when the arrival date is later", () => {
    const f = filled();
    f.outbound = { ...f.outbound, departTime: "22:00", arriveTime: "01:00", arriveDate: "2027-01-14" };
    expect(buildFlight(f, meta)).toMatchObject({ ok: true, flight: { outbound: { arriveDate: "2027-01-14" } } });
  });

  it("rejects an arrival date before the departure date", () => {
    const f = filled();
    f.back = { ...f.back, arriveDate: "2027-01-15" };
    expect(buildFlight(f, meta)).toEqual({ ok: false, errors: { "back.arriveDate": "The arrival date can't be before the departure date." } });
  });

  it("names each missing field separately", () => {
    const f = filled();
    f.outbound = { date: "", airline: "", flightNumber: "", departTime: "", arriveTime: "", arriveDate: "" };
    const r = buildFlight({ ...f, travelers: "0" }, meta);
    expect(r).toEqual({ ok: false, errors: {
      "outbound.date": "Choose the date of the outbound flight.", "outbound.airline": "Enter the airline.",
      "outbound.departTime": "Choose the departure time.", "outbound.arriveTime": "Choose the arrival time.",
      travelers: "Enter how many people are on this flight (1 to 60).",
    } });
  });

  it("treats an untouched return as not entered, and validates it once started", () => {
    const blank = filled();
    blank.back = { date: "2027-01-16", airline: "", flightNumber: "", departTime: "", arriveTime: "", arriveDate: "" };
    const r = buildFlight(blank, meta);
    expect(r.ok && r.flight.back).toBeUndefined();
    blank.back = { ...blank.back, airline: "Delta" };
    expect(buildFlight(blank, meta)).toEqual({ ok: false, errors: { "back.departTime": "Choose the departure time.", "back.arriveTime": "Choose the arrival time." } });
  });

  it("rejects a return before the outbound flight and an odd flight number", () => {
    const f = filled();
    f.back = { ...f.back, date: "2027-01-12" };
    f.outbound = { ...f.outbound, flightNumber: "DL#12" };
    expect(buildFlight(f, meta)).toEqual({ ok: false, errors: { "outbound.flightNumber": "Use letters and numbers only, like DL 1234." } });
    f.outbound = { ...f.outbound, flightNumber: "" };
    expect(buildFlight(f, meta)).toEqual({ ok: false, errors: { "back.date": "The return flight can't be before the outbound flight." } });
  });

  it("round-trips a saved flight through the edit form", () => {
    const f = saved();
    expect(buildFlight(flightToForm(f, input), meta)).toEqual({ ok: true, flight: f });
  });
});

describe("saved flights on a trip", () => {
  it("keeps one flight per city: saving again replaces it", () => {
    const list = upsertFlight(upsertFlight([], saved({ status: "selected" })), saved({ id: "fl2", pricePerPerson: 400 }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "fl2", status: "booked", pricePerPerson: 400 });
  });

  it("lists every departure city, and keeps a flight whose city was removed", () => {
    const rows = flightRows({ ...input, origins: [{ city: "NYC", travelers: 1 }], flights: [saved()] });
    expect(rows.map((r) => [r.city, r.optionId, r.travelers, !!r.flight])).toEqual([["NYC", "0:NYC", 1, false], ["ATL", null, 3, true]]);
  });

  it("counts a saved flight once when the same city is listed twice", () => {
    const twice = { ...input, origins: [{ city: "ATL", travelers: 3 }, { city: "ATL", travelers: 2 }], flights: [saved()] };
    expect(flightRows(twice).map((r) => [r.optionId, r.travelers, !!r.flight])).toEqual([["0:ATL", 3, true], ["1:ATL", 2, false]]);
    expect(flightTotals(twice, { ATL: 500 })).toMatchObject({ entered: 960, estimated: 1000, total: 1960 });
  });

  it("survives Skip, surprise me even though departure cities are dropped", () => {
    const surprised = surpriseTripInput({ ...input, flights: [saved()] });
    expect(surprised.origins).toBeUndefined();
    expect(surprised.flights).toEqual([saved()]);
    expect(flightRows(surprised).map((r) => r.city)).toEqual(["ATL"]);
  });

  it("flags flights outside the trip dates without dropping them", () => {
    const moved = { ...input, checkIn: "2027-02-01", checkOut: "2027-02-04", flights: [saved()] };
    expect(flightsOutsideTrip(moved)).toEqual([{ flight: saved(), legs: ["outbound", "return"] }]);
    expect(moved.flights).toHaveLength(1);
    expect(flightsOutsideTrip({ ...input, flights: [saved()] })).toEqual([]);
    expect(flightsOutsideTrip({ ...input, checkOut: "2027-01-15", flights: [saved()] })).toEqual([{ flight: saved(), legs: ["return"] }]);
    // A flight on the form's own flight dates (a day either side of the stay) is fine.
    expect(flightsOutsideTrip({ ...input, checkOut: "2027-01-15", returnDate: "2027-01-16", flights: [saved()] })).toEqual([]);
  });
});

describe("flight costs", () => {
  const trip = state({ ...input, flights: [saved()] });
  const estimates = { ATL: 500, NYC: 200 };

  it("replaces the estimate for a city with the entered price and labels the source", () => {
    expect(flightFares(trip.input, estimates)).toEqual([
      { city: "ATL", travelers: 3, fare: 320, source: "booked" },
      { city: "NYC", travelers: 1, fare: 200, source: "estimate" },
    ]);
    expect(flightTotals(trip.input, estimates)).toEqual({ entered: 960, estimated: 200, total: 1160, missing: [] });
    expect(flightTotal(trip, estimates)).toBe(1160);
  });

  it("keeps the estimate when the saved flight has no price", () => {
    const noPrice = state({ ...input, flights: [{ ...saved({ status: "selected" }), pricePerPerson: undefined }] });
    expect(flightFares(noPrice.input, estimates)[0]).toEqual({ city: "ATL", travelers: 3, fare: 500, source: "estimate" });
    expect(flightTotals(noPrice.input, {}).missing).toEqual(["ATL", "NYC"]);
  });

  it("uses the entered traveler count for that city's total", () => {
    expect(flightTotal(state({ ...input, flights: [saved({ travelers: 2 })] }), estimates)).toBe(320 * 2 + 200);
  });

  it("feeds the per-person split, evenly or each paying their own", () => {
    const zero = state({ ...trip.input });
    zero.extras = { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 };
    const members = [{ id: "a", origin: "ATL" }, { id: "b", origin: "NYC" }, { id: "c", origin: null }, { id: "d", origin: "ATL" }];
    expect(memberShares(zero, members, { flightSplit: "own", fares: estimates })).toEqual({ a: 320, b: 200, c: 0, d: 320 });
    expect(memberShares(zero, members, { flightSplit: "even", fares: estimates })).toEqual({ a: 290, b: 290, c: 290, d: 290 });
  });
});

describe("flights elsewhere", () => {
  it("tells the assistant only what was typed", () => {
    const text = flightsContext({ ...input, flights: [saved()] });
    expect(text).toContain('From "ATL" (3 travelers), Booked: outbound 2027-01-13 Delta DL 1234, departs 08:00, arrives 10:15; return 2027-01-16 Delta, departs 18:00, arrives 21:30; $320 per person');
    expect(text).toContain("No flight entered yet from: NYC.");
    expect(text).toContain("never invent");
    expect(flightsContext(input)).toBe("");
    const partial = flightsContext({ ...input, flights: [{ ...saved({ status: "selected" }), back: undefined, pricePerPerson: undefined }] });
    expect(partial).toContain("Selected, not booked yet");
    expect(partial).toContain("return not entered; price not entered");
    expect(describeTrip(state({ ...input, flights: [saved()] }))).toContain("Flights the group entered");
  });

  it("is kept by the saved draft and rejected when malformed", () => {
    const draft: DraftSnapshot = {
      form: { destination: "Austin, TX", checkIn: "2027-01-13", checkOut: "2027-01-16", people: "4", vibe: "", budget: 1000, tripType: "group", lodging: "both", pace: "Balanced", groupVibe: "Chill" },
      step: 2, flexible: true, interests: [], customInterest: "", origins: [{ city: "ATL", travelers: "3" }], departDate: null, returnDate: null, trip: null, flights: [saved()],
    };
    expect(draftSchema.parse(draft).flights).toEqual([saved()]);
    const { flights: _f, ...old } = draft;
    expect(draftSchema.parse(old).flights).toBeUndefined();
    expect(draftSchema.safeParse({ ...draft, flights: [{ ...saved(), status: "confirmed" }] }).success).toBe(false);
    expect(draftSchema.safeParse({ ...draft, flights: [{ ...saved(), confirmationCode: "ABC123" }] }).data?.flights?.[0]).not.toHaveProperty("confirmationCode");
  });

  it("ticks the flights step once a flight is saved", () => {
    const flights = (s: TripState) => planningChecklist(s, false).items.find((i) => i.id === "flights");
    expect(flights(state(input))?.done).toBe(false);
    expect(flights(state({ ...input, flights: [saved()] }))?.done).toBe(true);
    expect(flights(state(surpriseTripInput({ ...input, flights: [saved()] })))).toMatchObject({ label: "Add flights", done: true });
  });
});
