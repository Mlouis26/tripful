import { describe, expect, it } from "vitest";
import { calcTotals, defaultExtras, type Activity, type TripState } from "./trip";
import { defaultResultPicks, pollRevision, projectResults, validateResultSelection, type CountedPoll } from "./group-results";

const activity = (id: string, costPerPerson = 100, durationHours = 2): Activity => ({ id, name: id, category: "Food and dining", costPerPerson, description: "", durationHours });
const trip = (activities: Activity[] = [activity("a1")], input: Partial<TripState["input"]> = {}): TripState => ({
  input: { destination: "Austin", checkIn: "2027-01-12", checkOut: "2027-01-14", people: 6, vibe: "Chill", ...input },
  suggestions: { stays: [], activities },
  selectedStayId: null,
  selectedActivityIds: [],
  selectedFlights: [],
  extras: defaultExtras,
  groomFree: false,
  itinerary: {},
});
const poll = (id: string, kind: CountedPoll["kind"], refId: string, yes = 0, maybe = 0, no = 0): CountedPoll => ({
  id, kind, refId, label: refId, locked: false, notPicked: false,
  counts: { yes, maybe, no },
});

describe("lock results defaults", () => {
  it("counts everyone invited, including people who have not joined", () => {
    const state = trip([activity("a1"), activity("a2")], { people: 5 });
    const polls = [poll("p1", "activity", "a1", 2), poll("p2", "activity", "a2", 3)];
    expect(defaultResultPicks(state, polls, 5).selectedPollIds).toEqual(["p2"]);
  });

  it("uses the full headcount for an even split and ignores covered status", () => {
    const state = trip([activity("a1")], { people: 6 });
    expect(defaultResultPicks(state, [poll("p1", "activity", "a1", 3)], 6).selectedPollIds).toEqual(["p1"]);
    expect(defaultResultPicks(state, [poll("p1", "activity", "a1", 2)], 6).selectedPollIds).toEqual([]);
  });

  it("leaves a stay with zero votes as a tie for the organizer", () => {
    const state = trip();
    const picks = defaultResultPicks(state, [poll("s1", "stay", "stay-1"), poll("s2", "stay", "stay-2")], 6);
    expect(picks.selectedPollIds).toEqual([]);
    expect(picks.ties).toEqual(["stay"]);
  });

  it("distinguishes equal points from unequal Yes counts when ranking stays", () => {
    const state = trip();
    const first = poll("s1", "stay", "stay-1", 1, 2, 0);
    const second = poll("s2", "stay", "stay-2", 2, 0, 1);
    expect(defaultResultPicks(state, [first, second], 6).selectedPollIds).toEqual(["s2"]);
    expect(defaultResultPicks(state, [{ ...second, counts: { yes: 1, maybe: 2, no: 0 } }, first], 6).ties).toEqual(["stay"]);
  });

  it("requires one flight per departure city and never mixes cities", () => {
    const state = trip([], { origins: [{ city: "ATL", travelers: 3 }, { city: "Chicago", travelers: 3 }] });
    const polls = [poll("f1", "flight", "0:ATL", 4), poll("f2", "flight", "0:ATL", 2), poll("f3", "flight", "1:Chicago", 3)];
    expect(defaultResultPicks(state, polls, 6).selectedPollIds).toEqual(["f1", "f3"]);
    expect(validateResultSelection(state, polls, ["f1", "f3"])).toBeNull();
    expect(validateResultSelection(state, polls, ["f1"])).toBe("Choose exactly one flight option from Chicago.");
    expect(validateResultSelection(state, polls, ["f1", "f2", "f3"])).toBe("Choose exactly one flight option from ATL.");
  });
});

describe("result projection", () => {
  it("drops unselected activity votes from the itinerary and selected activities", () => {
    const state = trip([activity("a1"), activity("a2")], { people: 6 });
    state.selectedActivityIds = ["a1", "a2"];
    state.itinerary = { "0:morning": ["a1", "a2"] };
    const result = projectResults(state, [poll("p1", "activity", "a1"), poll("p2", "activity", "a2")], ["p1"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.trip.selectedActivityIds).toEqual(["a1"]);
      expect(Object.values(result.trip.itinerary ?? {}).flat()).toEqual(["a1"]);
    }
  });

  it("refuses to place a chosen activity over a set plan", () => {
    const state = trip([activity("a1")], {
      checkIn: "2027-01-12", checkOut: "2027-01-12",
      setPlans: [{ id: "set", name: "Booked event", day: "2027-01-12", start: "00:00", end: "23:59" }],
    });
    const result = projectResults(state, [poll("p1", "activity", "a1")], ["p1"]);
    expect(result).toEqual({ ok: false, error: "a1 could not be placed without overlapping a set plan. Leave it unpicked or change the itinerary first." });
  });

  it("keeps the projected final total in the existing cost math", () => {
    const state = trip([{ ...activity("a1", 0), groupTotal: 1000 }], { people: 5 });
    const result = projectResults(state, [poll("p1", "activity", "a1")], ["p1"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const covered = { ...result.trip, covered: 1, extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 } };
      expect(calcTotals(covered).perPerson).toBe(250);
    }
  });

  it("rejects an unknown selected option before any write", () => {
    expect(validateResultSelection(trip(), [poll("p1", "activity", "a1")], ["missing"])).toBe("One of the selected options is no longer available. Refresh and try again.");
  });

  it("sorts the review revision so reordering polls is not a change", () => {
    expect(pollRevision([poll("p2", "activity", "a2"), poll("p1", "activity", "a1")])).toEqual([
      { id: "p1", kind: "activity", refId: "a1", locked: false, notPicked: false },
      { id: "p2", kind: "activity", refId: "a2", locked: false, notPicked: false },
    ]);
  });
});
