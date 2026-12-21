import { describe, expect, it } from "vitest";
import { activityTag, activityToForm, bookingLink, durationLabel, emptyActivityForm, priceLabel, readActivityForm, siteMentions, userActivity, whyLine } from "./activities";
import { activityLike } from "./group";
import { calcTotals, defaultExtras, pickedPerPerson, type Activity, type TripState } from "./trip";

const input = { destination: "Austin, TX", checkIn: "2027-03-05", checkOut: "2027-03-07", people: 4, vibe: "" };
const ai: Activity = { id: "a1", name: "Texas barbecue lunch", category: "Food", interest: "Food", costPerPerson: 30, description: "", durationHours: 1.5 };
const base: TripState = {
  input, suggestions: { stays: [], activities: [ai] }, selectedStayId: null, selectedActivityIds: [],
  extras: { ...defaultExtras, foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false,
};

describe("activity links", () => {
  it("says Search for options and searches the activity plus the destination when there is no verified link", () => {
    const l = bookingLink(ai, input);
    expect(l.label).toBe("Search for options");
    expect(l.href).toBe(`https://www.google.com/search?q=${encodeURIComponent("Texas barbecue lunch Austin, TX")}`);
  });
  it("says Book on provider site only when the activity carries a real web link", () => {
    expect(bookingLink({ ...ai, website: "https://franklinbbq.com" }, input)).toEqual({ kind: "book", href: "https://franklinbbq.com", label: "Book on provider site" });
    expect(bookingLink({ ...ai, website: "javascript:alert(1)" }, input).kind).toBe("search");
    expect(bookingLink({ ...ai, website: null }, input).kind).toBe("search");
  });
  it("accepts a site for a business only when the page or address names it", () => {
    expect(siteMentions("Franklin Barbecue", "<title>Franklin Barbecue | Austin</title>", "franklinbbq.com")).toBe(true);
    expect(siteMentions("Franklin Barbecue", "<title>Welcome</title>", "franklinbarbecue.com")).toBe(true);
    expect(siteMentions("Franklin Barbecue", "<title>Domain for sale</title><p>Buy this domain</p>", "example.com")).toBe(false);
    expect(siteMentions("Franklin Barbecue", "<p>Benjamin Franklin biography</p>", "history.org")).toBe(false);
    expect(siteMentions("The", "<p>the</p>", "the.com")).toBe(false);
  });
});

describe("why this pick", () => {
  it("uses the AI's line when there is one", () => {
    expect(whyLine({ ...ai, whyThisPick: " Fits your $500 budget. " }, { interests: ["Food"] })).toBe("Fits your $500 budget.");
  });
  it("falls back to the group's own interest or pace, and never invents a reason", () => {
    expect(whyLine(ai, { interests: ["Food", "Outdoors"] })).toBe("Matches your group's interest in food.");
    expect(whyLine(ai, { interests: ["Outdoors"], pace: "Relaxed" })).toBe("Short enough to suit your relaxed pace.");
    expect(whyLine(ai, { interests: ["Outdoors"], pace: "Balanced", budget: 500 })).toBeNull();
  });
  it("is not shown for activities people added", () => {
    expect(whyLine({ ...ai, source: "user", whyThisPick: "x" }, { interests: ["Food"] })).toBeNull();
  });
});

describe("tags and labels", () => {
  it("tags who added an activity from the viewer's side", () => {
    expect(activityTag({ source: "user" }, { guest: false, mine: false })).toBe("Added by you");
    expect(activityTag({ source: "user" }, { guest: true, mine: false })).toBe("Added by the organizer");
    expect(activityTag({ source: "group", suggestedBy: "Ana" }, { guest: true, mine: true })).toBe("Added by you");
    expect(activityTag({ source: "group", suggestedBy: "Ana" }, { guest: false, mine: false })).toBe("Added by Ana");
    expect(activityTag({}, { guest: false, mine: false })).toBe("AI suggested");
  });
  it("labels price and duration", () => {
    expect(priceLabel(ai, 4)).toBe("$30 / person");
    expect(priceLabel({ ...ai, costPerPerson: 0 }, 4)).toBe("Free");
    expect(priceLabel({ ...ai, costPerPerson: 0, groupTotal: 250 }, 4)).toBe("$62.50 / person");
    expect(priceLabel({ ...ai, costUnknown: true }, 4)).toBe("Price not set");
    expect(durationLabel(1.5)).toBe("1.5 hrs");
    expect(durationLabel(1)).toBe("1 hr");
    expect(durationLabel(0.5)).toBe("30 min");
    expect(durationLabel(undefined)).toBeNull();
  });
});

describe("add your own activity", () => {
  const form = { ...emptyActivityForm, name: " Hibachi dinner ", price: "45" };
  it("needs a name and a price, and reports each problem on its own field", () => {
    const r = readActivityForm({ ...emptyActivityForm, link: "franklinbbq", duration: "abc" }, 4);
    expect(r).toEqual({ ok: false, errors: { name: "Enter a name for the activity.", link: "Paste the full link, starting with https://", price: "Enter a price, or 0 if it's free.", duration: "Enter the length in hours, like 1.5." } });
    expect(readActivityForm({ ...form, price: "-5" }, 4)).toMatchObject({ ok: false, errors: { price: "The price must be a number, like 45." } });
  });
  it("keeps link, duration and notes optional and allows a free activity", () => {
    const r = readActivityForm({ ...form, price: "0" }, 4);
    expect(r).toEqual({ ok: true, details: { name: "Hibachi dinner", link: null, notes: "", costPerPerson: 0, groupTotal: null, durationHours: null } });
  });
  it("divides a group total by the number of people", () => {
    const r = readActivityForm({ ...form, price: "250", priceType: "total", duration: "2", link: "https://example.com/book", notes: "Saturday" }, 4);
    expect(r).toEqual({ ok: true, details: { name: "Hibachi dinner", link: "https://example.com/book", notes: "Saturday", costPerPerson: 62.5, groupTotal: 250, durationHours: 2 } });
  });
  it("saves it as a user activity that reopens in the form unchanged", () => {
    const r = readActivityForm({ ...form, price: "250", priceType: "total", duration: "2", link: "https://example.com/book", notes: "Saturday" }, 4);
    if (!r.ok) throw new Error("expected ok");
    const a = userActivity(r.details, "m:1");
    expect(a).toMatchObject({ id: "m:1", source: "user", name: "Hibachi dinner", website: "https://example.com/book", groupTotal: 250, costPerPerson: 62.5, durationHours: 2 });
    expect(bookingLink(a, input).label).toBe("Book on provider site");
    expect(activityToForm(a)).toEqual({ name: "Hibachi dinner", link: "https://example.com/book", price: "250", priceType: "total", duration: "2", notes: "Saturday" });
  });
});

describe("activity costs", () => {
  const own = userActivity({ name: "Boat", link: null, notes: "", costPerPerson: 62.5, groupTotal: 250, durationHours: null }, "m:1");
  const s: TripState = { ...base, suggestions: { stays: [], activities: [ai, own] } };
  it("shows nothing picked until an activity is on the itinerary", () => {
    expect(pickedPerPerson(s)).toBe(0);
  });
  it("adds itinerary activities per person and into the trip total and split", () => {
    const planned = { ...s, itinerary: { "0:morning": ["a1"], "0:evening": ["m:1"] } };
    expect(pickedPerPerson(planned)).toBe(92.5);
    const t = calcTotals(planned);
    expect(t.activities).toBe(370); // 30 x 4 + 250
    expect(t.total).toBe(370);
    expect(t.perPerson).toBe(92.5);
  });
  it("keeps a group total fixed when the head count changes", () => {
    const planned = { ...s, input: { ...input, people: 5 }, itinerary: { "0:evening": ["m:1"] } };
    expect(calcTotals(planned).activities).toBe(250);
    expect(pickedPerPerson(planned)).toBe(50);
  });
});

describe("thumbs-up", () => {
  const poll = { kind: "activity" as const, refId: "a1", counts: { yes: 3, maybe: 1, no: 2 }, myChoice: "yes" as const, locked: false, deadline: null };
  it("counts Yes votes and knows the viewer's own", () => {
    expect(activityLike([poll], "a1")).toEqual({ count: 3, mine: true, closed: false });
    expect(activityLike([{ ...poll, myChoice: "maybe" }], "a1").mine).toBe(false);
    expect(activityLike([poll], "other")).toEqual({ count: 0, mine: false, closed: false });
    expect(activityLike([{ ...poll, kind: "stay" }], "a1").count).toBe(0);
  });
  it("closes once the pick is locked or the deadline passed", () => {
    expect(activityLike([{ ...poll, locked: true }], "a1").closed).toBe(true);
    expect(activityLike([{ ...poll, deadline: "2026-01-01T00:00:00Z" }], "a1", Date.parse("2026-02-01T00:00:00Z")).closed).toBe(true);
  });
});
