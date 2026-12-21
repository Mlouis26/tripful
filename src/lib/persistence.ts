import { z } from "zod";
import type { GroupVibe, Lodging, Pace, SetPlan, TripState, TripType } from "./trip";
import type { SavedFlight } from "./flights";

export const AUTOSAVE_DELAY = 1000;
export type PlanningForm = { destination: string; checkIn: string; checkOut: string; people: string; vibe: string; budget: number; tripType: TripType; lodging: Lodging; pace: Pace; groupVibe: GroupVibe };
export type DraftSnapshot = {
  form: PlanningForm; step: 1 | 2; flexible: boolean; interests: string[]; customInterest: string;
  origins: { city: string; travelers: string }[]; departDate: string | null; returnDate: string | null;
  trip: TripState | null;
  /** Optional so drafts saved before set plans existed still load. */
  setPlans?: SetPlan[] | undefined;
  /** Optional so drafts saved before flight entries existed still load. */
  flights?: SavedFlight[] | undefined;
};
export const setPlanSchema = z.object({
  id: z.string().min(1).max(60), name: z.string().trim().min(1).max(120), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endsNextDay: z.boolean().optional(), place: z.string().trim().max(120).optional(), costPerPerson: z.number().min(0).max(100000).optional(),
});
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const flightLegSchema = z.object({ date: day, airline: z.string().trim().min(1).max(60), flightNumber: z.string().trim().max(8).optional(), departTime: clock, arriveTime: clock, arriveDate: day.optional() });
export const savedFlightSchema = z.object({
  id: z.string().min(1).max(60), city: z.string().min(1).max(80), status: z.enum(["booked", "selected"]),
  outbound: flightLegSchema, back: flightLegSchema.optional(), pricePerPerson: z.number().min(0).max(100000).optional(), travelers: z.number().int().min(1).max(60),
});
export const draftSchema = z.object({
  form: z.object({ destination: z.string().max(120), checkIn: z.string().max(10), checkOut: z.string().max(10), people: z.string().max(5), vibe: z.string().max(500), budget: z.number().min(0).max(100000), tripType: z.enum(["bachelor", "group", "couples"]), lodging: z.enum(["airbnb", "hotel", "both"]), pace: z.enum(["Relaxed", "Balanced", "Packed"]), groupVibe: z.enum(["Chill", "Party", "Luxury", "Budget-friendly", "Adventurous"]) }),
  step: z.union([z.literal(1), z.literal(2)]), flexible: z.boolean(), interests: z.array(z.string().max(40)).max(20), customInterest: z.string().max(40),
  origins: z.array(z.object({ city: z.string().max(80), travelers: z.string().max(5) })).max(20), departDate: z.string().max(10).nullable(), returnDate: z.string().max(10).nullable(),
  trip: z.custom<TripState>((s) => {
    if (!s || typeof s !== "object") return false;
    const t = s as TripState;
    return Boolean(t.input && typeof t.input.destination === "string" && t.suggestions && Array.isArray(t.suggestions.stays) && Array.isArray(t.suggestions.activities) && Array.isArray(t.selectedActivityIds) && t.extras && typeof t.groomFree === "boolean");
  }).nullable(),
  setPlans: z.array(setPlanSchema).max(20).optional(),
  flights: z.array(savedFlightSchema).max(20).optional(),
}).refine((s) => JSON.stringify(s).length < 200000, "Trip is too large.");

export function tripColumns(snapshot: DraftSnapshot) {
  const t = snapshot.trip;
  const f = snapshot.form;
  return {
    trip_type: t?.input.tripType ?? f.tripType,
    destination: t?.input.destination ?? f.destination,
    check_in: t?.input.checkIn ?? f.checkIn,
    check_out: t?.input.checkOut ?? f.checkOut,
    number_of_people: t?.input.people ?? Math.max(1, Number(f.people) || 1),
    preferences: t ? { budget: t.input.budget ?? null, interests: t.input.interests ?? [], pace: t.input.pace ?? "Balanced", vibe: t.input.groupVibe ?? t.input.vibe, notes: t.input.notes ?? "", lodging: t.input.lodging ?? "both" } : { budget: snapshot.flexible ? null : f.budget, interests: snapshot.interests, pace: f.pace, vibe: f.groupVibe, notes: f.vibe, lodging: f.lodging },
    selected_stay_options: { selectedStayId: t?.selectedStayId ?? null, stayPicks: t?.stayPicks ?? {} },
    selected_flights: t?.selectedFlights ?? [],
    selected_activities: t?.selectedActivityIds ?? [],
    itinerary_data: t?.itinerary ?? {},
  };
}

/** Account ownership always takes precedence over a former guest token. */
export function guestOwnsTrip(row: { owner_user_id: string | null; guest_token: string | null; is_shared: boolean }, hash: string) {
  return !row.is_shared && row.owner_user_id === null && row.guest_token === hash;
}

const TOKEN_KEY = "tripful.planner.guest.v1";
const ACTIVE_KEY = "tripful.planner.active.v1";
export function guestToken() {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) { token = crypto.randomUUID() + crypto.randomUUID(); localStorage.setItem(TOKEN_KEY, token); }
  return token;
}
export function activeTripId() { return localStorage.getItem(ACTIVE_KEY); }
export function setActiveTripId(id: string | null) { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); }