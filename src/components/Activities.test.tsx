import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActivityCard } from "./Activities";
import { defaultExtras, type Activity, type TripState } from "@/lib/trip";

const state: TripState = {
  input: { destination: "Austin, TX", checkIn: "2027-03-05", checkOut: "2027-03-07", people: 4, vibe: "", interests: ["Food"] },
  suggestions: { stays: [], activities: [] }, selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false,
};
const ai: Activity = { id: "a1", name: "Texas barbecue lunch", category: "Food", costPerPerson: 30, description: "Smoked brisket.", durationHours: 1.5, whyThisPick: "Matches your interest in food." };
const card = (a: Activity, like?: { count: number; mine: boolean }) =>
  render(<ActivityCard a={a} state={state} viewer={{ guest: false, mine: false }} place={null} ticked={false} showLike like={like ? { ...like, closed: false, toggle: () => {} } : undefined} onPlace={() => {}} onUntick={() => {}} />);

describe("activity card", () => {
  it("shows price as an estimate, duration, the why line and the itinerary and vote buttons", () => {
    card(ai, { count: 2, mine: true });
    expect(screen.getByText("$30 / person")).toBeInTheDocument();
    expect(screen.getByText("Estimate")).toBeInTheDocument();
    expect(screen.getByText("Prices may change on the provider's site.")).toBeInTheDocument();
    expect(screen.getByText("1.5 hrs")).toBeInTheDocument();
    expect(screen.getByText("Matches your interest in food.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add to itinerary/ })).toBeInTheDocument();
    const thumb = screen.getByRole("button", { name: /thumbs up for Texas barbecue lunch\. 2 votes/ });
    expect(thumb).toHaveAttribute("aria-pressed", "true");
  });
  it("never offers a booking button for an AI idea without a verified link", () => {
    card({ ...ai, provider: "Made Up BBQ Co" });
    const link = screen.getByRole("link", { name: /Search for options/ });
    expect(link).toHaveAttribute("href", expect.stringContaining("google.com/search"));
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByRole("link", { name: /Book on provider site/ })).toBeNull();
    expect(screen.queryByText(/Made Up BBQ Co/)).toBeNull();
  });
  it("offers Book on provider site for a link a person added, with the Added by you tag", () => {
    card({ ...ai, source: "user", website: "https://example.com/book" });
    expect(screen.getByRole("link", { name: /Book on provider site/ })).toHaveAttribute("href", "https://example.com/book");
    expect(screen.getByText("Added by you")).toBeInTheDocument();
  });
});
