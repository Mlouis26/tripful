import { describe, expect, it } from "vitest";
import { personalizationContext, surpriseTripInput, type TripInput } from "./trip";

const input: TripInput = {
  destination: "Austin, TX", checkIn: "2027-01-10", checkOut: "2027-01-13", people: 8,
  tripType: "couples", vibe: "Party", groupVibe: "Party", pace: "Packed", budget: 1500,
  interests: ["Food and dining", "Live music and events"], notes: "Vegetarian meals; avoid clubs",
  lodging: "hotel", origins: [{ city: "ATL", travelers: 4 }], departDate: "2027-01-09", returnDate: "2027-01-14",
};

describe("personalized trip generation", () => {
  it("passes the total per-person budget into generation", () => {
    expect(personalizationContext(input)).toContain("$1500 USD");
  });
  it("passes flexible budgets without a made-up spending limit", () => {
    const context = personalizationContext({ ...input, budget: null });
    expect(context).toContain("whole trip: Flexible");
    expect(context).not.toContain("$1500");
  });
  it("passes every selected interest into generation", () => {
    expect(personalizationContext(input)).toContain("Interests: Food and dining, Live music and events");
  });
  it("changes activity guidance for each pace", () => {
    expect(personalizationContext({ ...input, pace: "Relaxed" })).toContain("ample downtime");
    expect(personalizationContext({ ...input, pace: "Balanced" })).toContain("Balance activities with downtime");
    expect(personalizationContext(input)).toContain("more experiences");
  });
  it("passes the selected group vibe into generation", () => {
    expect(personalizationContext({ ...input, groupVibe: "Budget-friendly" })).toContain("Group vibe: Budget-friendly");
  });
  it("passes dietary needs and things to avoid into generation", () => {
    expect(personalizationContext(input)).toContain("Vegetarian meals; avoid clubs");
  });
  it("requires a reason grounded in interests or budget for every stay and activity", () => {
    expect(personalizationContext(input)).toContain("For every stay and activity, whyThisPick");
    expect(personalizationContext(input)).toContain("referencing a specific selected interest or the stated budget");
  });
  it("skip uses balanced, flexible defaults without losing where and when", () => {
    expect(surpriseTripInput(input)).toEqual({
      destination: "Austin, TX", checkIn: "2027-01-10", checkOut: "2027-01-13", people: 8,
      tripType: "couples", vibe: "fun, social", groupVibe: "Chill", pace: "Balanced", budget: null,
      interests: [], notes: "", lodging: "both",
    });
  });
  it("skip does not overwrite the user's previous personalizations", () => {
    surpriseTripInput(input);
    expect(input).toMatchObject({ budget: 1500, pace: "Packed", groupVibe: "Party", lodging: "hotel", interests: ["Food and dining", "Live music and events"], origins: [{ city: "ATL", travelers: 4 }] });
  });
});