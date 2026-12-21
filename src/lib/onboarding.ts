// First-time help: the "Planning progress" checklist and the quick guide's "seen" flag.
import { userStays, type TripState } from "./trip";
import { flightRows } from "./flights";

export type ChecklistId = "details" | "stay" | "flights" | "activities" | "invite";
export type ChecklistItem = {
  id: ChecklistId;
  label: string;
  done: boolean;
  /** Button text shown while this row is up next. */
  action: string;
  /** Element id the button scrolls to. */
  target: string;
};

/** Completion is always worked out from the trip itself, never ticked by hand. */
export function planningChecklist(state: TripState, invited: boolean) {
  const { input, suggestions } = state;
  const origins = input.origins ?? [];
  const flightIds = origins.map((o, i) => `${i}:${o.city}`);
  const known = new Set(suggestions.activities.map((a) => a.id));
  const onItinerary = Object.values(state.itinerary ?? {}).some((ids) => ids.some((id) => known.has(id)));
  const items: ChecklistItem[] = [
    { id: "details", label: "Trip details", done: true, action: "Edit trip", target: "trip-details" },
    { id: "stay", label: "Pick a place to stay", done: userStays(suggestions.stays).length > 0, action: "Find stays", target: "stays" },
    flightRows(input).length
      ? { id: "flights", label: "Add flights", done: (state.selectedFlights ?? []).some((id) => flightIds.includes(id)) || (input.flights ?? []).length > 0, action: "Choose flights", target: "flights" }
      : { id: "flights", label: "Flights (skipped)", done: true, action: "Choose flights", target: "flights" },
    { id: "activities", label: "Choose activities", done: onItinerary, action: "Choose activities", target: "activities" },
    { id: "invite", label: "Invite your group", done: invited, action: "Invite group", target: "invite-group" },
  ];
  return { items, done: items.filter((i) => i.done).length, total: items.length, nextId: items.find((i) => !i.done)?.id ?? null };
}

export const GUIDE_STEPS = [
  { title: "Tell us about your trip", body: "Pick where, when and who's coming." },
  { title: "Add stays and flights", body: "Search, copy the link, paste it in." },
  { title: "Build your days", body: "Tap Add to itinerary on any activity and pick the day and time. Use Move to change it later." },
  { title: "Invite your group", body: "Friends join from the link with just their name." },
] as const;

const GUIDE_KEY = "tripful.guide.seen.v1";
const INVITED_KEY = "tripful.invited.v1";
// Fallback for browsers where storage is blocked: at least don't repeat the guide in this tab.
let seenThisTab = false;

export function guideSeen(): boolean {
  if (seenThisTab) return true;
  try {
    return window.localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markGuideSeen() {
  seenThisTab = true;
  try {
    window.localStorage.setItem(GUIDE_KEY, "1");
  } catch {
    // Storage unavailable: the in-memory flag above still applies.
  }
}

/** Test helper. */
export function forgetGuideSeenThisTab() {
  seenThisTab = false;
}

function invitedIds(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(INVITED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a group was created from this saved trip in this browser. Unknown = false. */
export function wasInvited(tripId: string | null): boolean {
  return !!tripId && invitedIds().includes(tripId);
}

export function markInvited(tripId: string | null) {
  if (!tripId) return;
  try {
    window.localStorage.setItem(INVITED_KEY, JSON.stringify([...invitedIds().filter((x) => x !== tripId), tripId].slice(-50)));
  } catch {
    // Storage unavailable: the row simply stays unticked.
  }
}
