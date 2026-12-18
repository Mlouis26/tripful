import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ItineraryBoard, ItineraryDnd } from "./Itinerary";
import { defaultExtras, unplannedActivities, type TripState } from "@/lib/trip";

const act = (id: string, name: string) => ({ id, name, category: "Food", costPerPerson: 40 }) as TripState["suggestions"]["activities"][number];
const state: TripState = {
  input: {
    destination: "Austin", checkIn: "2027-03-05", checkOut: "2027-03-06", people: 6,
    setPlans: [{ id: "p1", name: "Concert", day: "2027-03-05", start: "18:00", end: "22:00" }],
  } as TripState["input"],
  suggestions: { stays: [], activities: [act("a1", "BBQ tour"), act("a2", "Kayaking")] },
  selectedStayId: null,
  selectedActivityIds: [],
  extras: defaultExtras,
  groomFree: false,
  itinerary: { "0:morning": ["a1"] },
};

describe("unplanned activities", () => {
  it("offers only activities that are not on the itinerary yet", () => {
    expect(unplannedActivities(state).map((a) => a.id)).toEqual(["a2"]);
    expect(unplannedActivities({ ...state, itinerary: undefined }).map((a) => a.id)).toEqual(["a1", "a2"]);
  });
});

describe("itinerary on phones (tap only)", () => {
  const board = () => render(<ItineraryDnd enabled={false} itinerary={state.itinerary ?? {}} activities={state.suggestions.activities} onChange={() => {}}><ItineraryBoard state={state} onChange={() => {}} tapOnly /></ItineraryDnd>);

  it("shows text Move and Remove buttons and no drag handle or drop hint", () => {
    board();
    expect(screen.getByRole("button", { name: "Move BBQ tour" })).toHaveTextContent("Move");
    expect(screen.getByRole("button", { name: "Remove BBQ tour" })).toHaveTextContent("Remove");
    expect(screen.queryByRole("button", { name: /^Drag / })).toBeNull();
    expect(screen.queryByText("Drop an activity here")).toBeNull();
  });

  it("puts Add activity on every empty open slot and never on a slot a set plan covers", () => {
    board();
    expect(screen.getByRole("button", { name: "Add activity to Day 1, Afternoon" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add activity to Day 1, Morning" })).toBeNull(); // already has an activity
    expect(screen.queryByRole("button", { name: "Add activity to Day 1, Evening" })).toBeNull(); // set plan
    expect(screen.getByText("Concert")).toBeInTheDocument();
  });
});

describe("itinerary on desktop", () => {
  it("keeps drag and drop as a shortcut", () => {
    render(<ItineraryDnd itinerary={state.itinerary ?? {}} activities={state.suggestions.activities} onChange={() => {}}><ItineraryBoard state={state} onChange={() => {}} /></ItineraryDnd>);
    expect(screen.getByRole("button", { name: "Drag BBQ tour" })).toBeInTheDocument();
    expect(screen.getAllByText("Drop an activity here").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Add activity to/ })).toBeNull();
  });
});
