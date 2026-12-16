import { describe, expect, it } from "vitest";
import { AUTOSAVE_DELAY, draftSchema, guestOwnsTrip, tripColumns, type DraftSnapshot } from "./persistence";
import { defaultExtras } from "./trip";

export const draftFixture: DraftSnapshot = {
  form: { destination: "Austin, TX", checkIn: "2027-01-12", checkOut: "2027-01-17", people: "6", vibe: "Vegetarian meals", budget: 1500, tripType: "group", lodging: "both", pace: "Relaxed", groupVibe: "Chill" },
  step: 2, flexible: false, interests: ["Food and dining", "Live music and events"], customInterest: "BBQ", origins: [{ city: "ATL", travelers: "4" }, { city: "Chicago", travelers: "2" }], departDate: null, returnDate: "2027-01-18",
  trip: { input: { destination: "Austin, TX", checkIn: "2027-01-12", checkOut: "2027-01-17", people: 6, vibe: "Chill", budget: 1500, interests: ["Food and dining"], pace: "Relaxed" }, suggestions: { stays: [], activities: [] }, selectedStayId: "hotel-2", stayPicks: { airbnb: "rental-1", hotel: "hotel-2" }, selectedFlights: ["0:ATL"], selectedActivityIds: ["a", "b"], itinerary: { "0:evening": ["b", "a"], "1:morning": ["c"] }, extras: defaultExtras, groomFree: true },
};
describe("trip persistence", () => {
  it("autosaves after one second", () => { expect(AUTOSAVE_DELAY).toBe(1000); });
  it("round-trips every form field, selection and itinerary order", () => {
    const restored = draftSchema.parse(JSON.parse(JSON.stringify(draftFixture)));
    expect(restored).toEqual(draftFixture);
    expect(restored.trip?.itinerary?.["0:evening"]).toEqual(["b", "a"]);
    expect(restored.returnDate).toBe("2027-01-18");
  });
  it("projects selected stays, flights, activities and preferences into storage", () => {
    const columns = tripColumns(draftFixture);
    expect(columns.selected_stay_options).toEqual({ selectedStayId: "hotel-2", stayPicks: { airbnb: "rental-1", hotel: "hotel-2" } });
    expect(columns.selected_flights).toEqual(["0:ATL"]);
    expect(columns.selected_activities).toEqual(["a", "b"]);
    expect(columns.preferences.budget).toBe(1500);
    expect(columns.number_of_people).toBe(6);
  });
  it("saves an ungenerated draft without requiring suggestions", () => {
    const draft = { ...draftFixture, trip: null, flexible: true };
    expect(draftSchema.parse(draft).step).toBe(2);
    expect(tripColumns(draft).preferences.budget).toBeNull();
    expect(tripColumns(draft).itinerary_data).toEqual({});
  });
  it("guests can access only unowned private trips with the matching token hash", () => {
    const row = { owner_user_id: null, guest_token: "correct-hash", is_shared: false };
    expect(guestOwnsTrip(row, "correct-hash")).toBe(true);
    expect(guestOwnsTrip(row, "wrong-hash")).toBe(false);
    expect(guestOwnsTrip({ ...row, owner_user_id: "account-owner" }, "correct-hash")).toBe(false);
    expect(guestOwnsTrip({ ...row, is_shared: true }, "correct-hash")).toBe(false);
  });
});
describe("set plans persistence", () => {
  const plan = { id: "p1", name: "Music festival", day: "2027-01-14", start: "14:00", end: "23:00", place: "Zilker Park", costPerPerson: 120 };
  it("round-trips set plans in the form and in the generated trip", () => {
    const draft: DraftSnapshot = { ...draftFixture, setPlans: [plan], trip: draftFixture.trip && { ...draftFixture.trip, input: { ...draftFixture.trip.input, setPlans: [plan] } } };
    const loaded = draftSchema.parse(JSON.parse(JSON.stringify(draft)));
    expect(loaded.setPlans).toEqual([plan]);
    expect(loaded.trip?.input.setPlans).toEqual([plan]);
  });
  it("still loads drafts saved before set plans existed", () => {
    expect(draftSchema.parse(JSON.parse(JSON.stringify(draftFixture))).setPlans).toBeUndefined();
  });
});
