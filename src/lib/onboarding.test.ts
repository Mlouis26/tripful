import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetGuideSeenThisTab, guideSeen, markGuideSeen, markInvited, planningChecklist, wasInvited } from "./onboarding";
import { defaultExtras, type TripState } from "./trip";

const base: TripState = {
  input: { destination: "Austin", checkIn: "2027-03-05", checkOut: "2027-03-08", people: 6 } as TripState["input"],
  suggestions: { stays: [], activities: [{ id: "a1", name: "BBQ tour", category: "Food", costPerPerson: 40 } as TripState["suggestions"]["activities"][number]] },
  selectedStayId: null,
  selectedActivityIds: [],
  extras: defaultExtras,
  groomFree: false,
};
const row = (s: TripState, id: string, invited = false) => planningChecklist(s, invited).items.find((i) => i.id === id)!;
const withOrigins = (s: TripState): TripState => ({ ...s, input: { ...s.input, origins: [{ city: "Boston", travelers: 3 }] } as TripState["input"] });

describe("planning checklist", () => {
  it("starts with only trip details done and the stay up next", () => {
    const c = planningChecklist(withOrigins(base), false);
    expect(c.items.map((i) => i.label)).toEqual(["Trip details", "Pick a place to stay", "Add flights", "Choose activities", "Invite your group"]);
    expect(c.done).toBe(1);
    expect(c.total).toBe(5);
    expect(c.nextId).toBe("stay");
    expect(row(withOrigins(base), "stay").action).toBe("Find stays");
  });

  it("ticks the stay once a person has added a listing, never for a legacy AI stay", () => {
    const stay = { id: "u1", name: "Lake house", nightlyPrice: 300 };
    const ai = { ...base, suggestions: { ...base.suggestions, stays: [stay] } } as TripState;
    expect(row(ai, "stay").done).toBe(false);
    const added = { ...base, suggestions: { ...base.suggestions, stays: [{ ...stay, source: "user" }] } } as TripState;
    expect(row(added, "stay").done).toBe(true);
  });

  it("counts flights as done and skipped when the trip has no departure cities", () => {
    const f = row(base, "flights");
    expect(f.label).toBe("Flights (skipped)");
    expect(f.done).toBe(true);
  });

  it("needs a selected flight option when there are departure cities", () => {
    const s = withOrigins(base);
    expect(row(s, "flights").done).toBe(false);
    expect(row({ ...s, selectedFlights: ["9:Nowhere"] }, "flights").done).toBe(false);
    expect(row({ ...s, selectedFlights: ["0:Boston"] }, "flights").done).toBe(true);
  });

  it("needs at least one existing activity on the itinerary", () => {
    expect(row({ ...base, selectedActivityIds: ["a1"] }, "activities").done).toBe(false);
    expect(row({ ...base, itinerary: { "0:evening": ["gone"] } }, "activities").done).toBe(false);
    expect(row({ ...base, itinerary: { "0:evening": ["a1"] } }, "activities").done).toBe(true);
  });

  it("ticks the invite only when a group is known, and finishes at 5 of 5", () => {
    expect(row(base, "invite").done).toBe(false);
    const all = { ...base, itinerary: { "0:evening": ["a1"] }, suggestions: { ...base.suggestions, stays: [{ id: "u1", name: "Lake house", nightlyPrice: 300, source: "user" }] } } as TripState;
    const c = planningChecklist(all, true);
    expect(c.done).toBe(5);
    expect(c.nextId).toBeNull();
  });
});

describe("guide seen flag", () => {
  beforeEach(() => { window.localStorage.clear(); forgetGuideSeenThisTab(); });
  afterEach(() => vi.restoreAllMocks());

  it("is unseen at first and stays seen across page loads", () => {
    expect(guideSeen()).toBe(false);
    markGuideSeen();
    forgetGuideSeenThisTab(); // a new page load
    expect(guideSeen()).toBe(true);
  });

  it("does not throw when storage is unavailable, and is not shown twice in one visit", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(guideSeen()).toBe(false);
    expect(() => markGuideSeen()).not.toThrow();
    expect(guideSeen()).toBe(true);
  });
});

describe("invited flag", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("remembers which saved trip a group was created from", () => {
    expect(wasInvited("t1")).toBe(false);
    markInvited("t1");
    expect(wasInvited("t1")).toBe(true);
    expect(wasInvited("t2")).toBe(false);
  });

  it("stays unticked when the trip id is unknown or storage fails", () => {
    markInvited(null);
    expect(wasInvited(null)).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => markInvited("t3")).not.toThrow();
    expect(wasInvited("t3")).toBe(false);
  });
});
