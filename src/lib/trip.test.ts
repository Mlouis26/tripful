import { describe, expect, it } from "vitest";
import { calcTotals, nightsBetween, tripTypeLabel, type TripState } from "./trip";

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
