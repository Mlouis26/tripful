export type TripInput = {
  destination: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string;
  people: number;
  vibe: string;
  budget?: number | null | undefined;
  origins?: Origin[] | undefined;
  departDate?: string | undefined; // flight out, defaults to checkIn
  returnDate?: string | undefined; // flight back, defaults to checkOut
  tripType?: TripType | undefined;
  lodging?: Lodging | undefined; // defaults to "both"
  interests?: string[] | undefined;
  pace?: Pace | undefined;
  groupVibe?: GroupVibe | undefined;
  notes?: string | undefined;
};

export const paceOptions = ["Relaxed", "Balanced", "Packed"] as const;
export type Pace = (typeof paceOptions)[number];
export const groupVibeOptions = ["Chill", "Party", "Luxury", "Budget-friendly", "Adventurous"] as const;
export type GroupVibe = (typeof groupVibeOptions)[number];

/** Skip only changes the submitted input; the user's form choices remain intact. */
export function surpriseTripInput(input: TripInput): TripInput {
  const { origins: _origins, departDate: _depart, returnDate: _return, ...base } = input;
  return { ...base, budget: null, interests: [], lodging: "both", pace: "Balanced", groupVibe: "Chill", vibe: "fun, social", notes: "" };
}

/** Shared by initial suggestions, regeneration and special requests. */
export function personalizationContext(input: TripInput): string {
  const pace = input.pace ?? "Balanced";
  return [
    `Budget per person for the whole trip: ${input.budget != null ? `$${input.budget} USD` : "Flexible"}. ${input.budget != null ? "Prioritize affordable activities within this total after allowing for lodging, food, drinks, transport and flights. Do not claim a budget fit you cannot support; flag trade-offs if the budget is unrealistic." : "Offer a realistic mix of price points."}`,
    `Interests: ${input.interests?.join(", ") || "A varied mix of local favorites"}.`,
    `Pace: ${pace}. ${pace === "Relaxed" ? "Favor shorter, low-effort activities, nearby venues and ample downtime." : pace === "Packed" ? "Favor a varied, active selection with more experiences and efficient travel between venues." : "Balance activities with downtime and manageable travel."}`,
    `Group vibe: ${input.groupVibe ?? (input.vibe || "Chill")}.`,
    input.notes ? `Additional group preferences (must-dos, dietary needs, things to avoid): ${input.notes}` : "",
    `For every activity, whyThisPick must be one short sentence referencing a specific selected interest or the stated budget (Flexible if no budget), with a concrete reason this option fits. Respect dietary needs and things to avoid. Do not invent user preferences.`,
  ].filter(Boolean).join("\n");
}

export type Lodging = "airbnb" | "hotel" | "both";
export const lodgingOptions = [
  { id: "airbnb", label: "Airbnb / vacation rental" },
  { id: "hotel", label: "Hotel" },
  { id: "both", label: "Both" },
] as const;

export const interestOptions = [
  "Food and dining", "Nightlife", "Beaches", "Outdoors and adventure", "Relaxing and spa",
  "Sightseeing", "Live music and events", "Shopping", "Sports",
];

export type Slot = "morning" | "afternoon" | "evening";
export const slots: { id: Slot; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];
/** Activity ids per `${dayIndex}:${slot}`, in order. */
export type Itinerary = Record<string, string[]>;
export const slotKey = (day: number, slot: Slot) => `${day}:${slot}`;
export const OVERLOAD_HOURS = 4;

/** One entry per calendar day from check-in to check-out, inclusive. */
export function tripDays(input: Pick<TripInput, "checkIn" | "checkOut">): string[] {
  const n = nightsBetween(input.checkIn, input.checkOut);
  const start = Date.parse(input.checkIn + "T00:00:00Z");
  if (Number.isNaN(start)) return [];
  return Array.from({ length: n + 1 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
}

export function slotHours(ids: string[], activities: Activity[]): number {
  return ids.reduce((h, id) => h + (activities.find((a) => a.id === id)?.durationHours ?? 0), 0);
}

/** Activities counted in the budget: anything ticked (older trips) or placed on the itinerary. */
export function plannedActivityIds(state: Pick<TripState, "selectedActivityIds" | "itinerary">): string[] {
  return [...new Set([...state.selectedActivityIds, ...Object.values(state.itinerary ?? {}).flat()])];
}

export type TripType = "bachelor" | "group" | "couples";

export const tripTypes = [
  { id: "bachelor", label: "Bachelor / Bachelorette" },
  { id: "group", label: "Group trip" },
  { id: "couples", label: "Couples trip" },
] as const;

export function tripTypeLabel(t?: TripType | undefined): string {
  if (t === "bachelor") return "bachelor/bachelorette trip";
  if (t === "couples") return "couples trip";
  return "group trip";
}

export type Origin = { city: string; travelers: number };

/** Home-form flight dates follow the trip until each field is manually edited. */
export function flightFormDates(
  origins: ReadonlyArray<{ city: string }>,
  trip: Pick<TripInput, "checkIn" | "checkOut">,
  departure: string | null,
  returnFlight: string | null,
) {
  const enabled = origins.some((origin) => origin.city.trim().length > 0);
  const depart = departure ?? trip.checkIn;
  const ret = returnFlight ?? trip.checkOut;
  const error = enabled && depart && ret && ret < depart
    ? "Your return flight is before departure. Choose the same day or a later date."
    : null;
  return { enabled, depart, ret, error };
}

/** A place to stay. Only listings a person added (source "user") are shown or counted; Tripful never invents properties. */
export type Stay = {
  id: string;
  name: string;
  nightlyPrice: number;
  source?: "user" | undefined;
  /** The listing page the user pasted. */
  url?: string | undefined;
  /** Set when the user entered a total for the whole stay instead of a nightly price. */
  totalPrice?: number | undefined;
  bedrooms?: number | undefined;
  beds?: number | undefined;
  // Legacy AI-suggested fields from older snapshots; never displayed.
  type?: "airbnb" | "hotel" | undefined;
  neighborhood?: string | undefined;
  whyItFits?: string | undefined;
  sleeps?: number | undefined;
  whyThisPick?: string | undefined;
};

/** Drops AI-suggested stays saved by older trips. */
export const userStays = (stays: Stay[]): Stay[] => stays.filter((s) => s.source === "user");
export const stayCost = (stay: Stay, nights: number): number => stay.totalPrice ?? stay.nightlyPrice * nights;

export type ListingForm = { url: string; name: string; price: string; priceType: "night" | "total"; bedrooms: string; beds: string };

/** Validates the "Add a listing" form and turns it into a stay. */
export function buildListing(f: ListingForm, nights: number, id: string): { ok: true; stay: Stay } | { ok: false; error: string } {
  const url = f.url.trim();
  const name = f.name.trim();
  const price = Number(f.price);
  const bedrooms = Number(f.bedrooms);
  const beds = Number(f.beds);
  if (!isHttpUrl(url) || url.length > 2000) return { ok: false, error: "Paste the full listing link, starting with https://" };
  if (!name || name.length > 120) return { ok: false, error: "Enter the listing name (up to 120 characters)." };
  if (!f.price.trim() || !Number.isFinite(price) || price <= 0 || price > 1000000) return { ok: false, error: "Enter the price shown on the listing." };
  if (!f.bedrooms.trim() || !Number.isInteger(bedrooms) || bedrooms < 0 || bedrooms > 100) return { ok: false, error: "Enter the number of bedrooms (0 for a studio)." };
  if (!f.beds.trim() || !Number.isInteger(beds) || beds < 1 || beds > 200) return { ok: false, error: "Enter the number of beds." };
  const total = f.priceType === "total";
  return { ok: true, stay: { id, source: "user", url, name, bedrooms, beds, nightlyPrice: total ? Math.round(price / Math.max(1, nights)) : price, ...(total ? { totalPrice: price } : {}) } };
}

/** Starting point for the nightly price cap: about 40% of the whole group's budget, spread over the nights. */
export function defaultMaxNightly(input: Pick<TripInput, "budget" | "people" | "checkIn" | "checkOut">): number | null {
  if (!input.budget) return null;
  const nights = Math.max(1, nightsBetween(input.checkIn, input.checkOut));
  return Math.max(50, Math.round((input.budget * Math.max(1, input.people) * 0.4) / nights / 10) * 10);
}

export type StaySearch = { site: "Airbnb" | "Vrbo" | "Booking.com"; href: string };

/** External searches prefilled with the trip; nothing here names a specific property. */
export function staySearchLinks(input: Pick<TripInput, "destination" | "checkIn" | "checkOut" | "people" | "lodging">, maxNightly?: number | null): StaySearch[] {
  const guests = String(Math.max(1, Math.floor(input.people || 1)));
  const max = maxNightly && maxNightly > 0 ? String(Math.round(maxNightly)) : null;
  const airbnb = new URLSearchParams({ checkin: input.checkIn, checkout: input.checkOut, adults: guests, ...(max ? { price_max: max } : {}) });
  const vrbo = new URLSearchParams({ destination: input.destination, startDate: input.checkIn, endDate: input.checkOut, adults: guests });
  if (max) { vrbo.append("price", "0"); vrbo.append("price", max); }
  const booking = new URLSearchParams({
    ss: input.destination, checkin: input.checkIn, checkout: input.checkOut, group_adults: guests,
    no_rooms: String(Math.max(1, Math.ceil(Number(guests) / 2))), selected_currency: "USD", ...(max ? { nflt: `price=USD-min-${max}-1` } : {}),
  });
  const all: StaySearch[] = [
    { site: "Airbnb", href: `https://www.airbnb.com/s/${encodeURIComponent(input.destination)}/homes?${airbnb}` },
    { site: "Vrbo", href: `https://www.vrbo.com/search?${vrbo}` },
    { site: "Booking.com", href: `https://www.booking.com/searchresults.html?${booking}` },
  ];
  const l = input.lodging ?? "both";
  return all.filter((x) => l === "both" || (l === "hotel" ? x.site === "Booking.com" : x.site !== "Booking.com"));
}

export type LinkKind = "venue" | "experience" | "event";

export type Activity = {
  id: string;
  name: string;
  category: string;
  costPerPerson: number;
  description: string;
  durationHours?: number | undefined;
  interest?: string | undefined;
  linkType?: LinkKind | undefined;
  /** Official site, only kept when the server could reach it (AI) or the guest typed it. */
  website?: string | null | undefined;
  bookingRequired?: boolean | undefined;
  /** "group" = suggested by a guest (never saved in the trip snapshot), otherwise AI. */
  source?: "ai" | "group" | undefined;
  suggestedBy?: string | undefined;
  notes?: string | undefined;
  costUnknown?: boolean | undefined;
  whyThisPick?: string | undefined;
};

export type ActivityLink = { href: string; label: string; icon: "map" | "web" | "reviews" };

export function isHttpUrl(s: string | null | undefined): boolean {
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function guessLinkType(category: string): LinkKind {
  const c = category.toLowerCase();
  if (/(concert|event|show|festival|game|match|comedy|theater|theatre)/.test(c)) return "event";
  if (/(food|restaurant|bar|brew|drink|nightlife|dining|bbq|cafe|club|pub|wine|cocktail|brunch)/.test(c)) return "venue";
  return "experience";
}

/** Search links that always resolve; an official website (if known) goes first with search as "More reviews". */
export function activityLinks(a: Pick<Activity, "name" | "category" | "linkType" | "website">, input: Pick<TripInput, "destination" | "checkIn" | "checkOut">): ActivityLink[] {
  const city = input.destination;
  const kind = a.linkType ?? guessLinkType(a.category);
  const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  let search: ActivityLink[];
  if (kind === "venue") {
    search = [{ href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.name} ${city}`)}`, label: "View details", icon: "map" }];
  } else if (kind === "event") {
    search = [{ href: google(`${a.name} ${city} ${input.checkIn} to ${input.checkOut}`), label: "View details", icon: "reviews" }];
  } else {
    search = [
      { href: google(`${a.name} ${city}`), label: "View details", icon: "reviews" },
      { href: `https://www.tripadvisor.com/Search?q=${encodeURIComponent(`${a.name} ${city}`)}`, label: "Tripadvisor", icon: "reviews" },
    ];
  }
  if (isHttpUrl(a.website)) return [{ href: a.website!, label: "View details", icon: "web" }, { ...search[0]!, label: "More reviews" }];
  return search;
}

export type Suggestions = { stays: Stay[]; activities: Activity[] };

export type Extras = {
  foodPerPersonPerDay: number;
  drinksPerPersonPerDay: number;
  transportPerPerson: number;
};

export type TripState = {
  input: TripInput;
  suggestions: Suggestions;
  selectedStayId: string | null;
  selectedActivityIds: string[];
  /** Selected origin-option ids; optional for older snapshots. */
  selectedFlights?: string[] | undefined;
  extras: Extras;
  groomFree: boolean;
  itinerary?: Itinerary | undefined;
  /** The chosen rental and chosen hotel, so totals can be compared; selectedStayId is the one counted. */
  stayPicks?: { airbnb?: string | null; hotel?: string | null } | undefined;
  /** Nightly price cap used in the stay searches; missing = suggested from the budget, null = no cap. */
  maxNightly?: number | null | undefined;
};

export const defaultExtras: Extras = {
  foodPerPersonPerDay: 60,
  drinksPerPersonPerDay: 50,
  transportPerPerson: 40,
};

export function nightsBetween(checkIn: string, checkOut: string): number {
  const a = Date.parse(checkIn + "T00:00:00Z");
  const b = Date.parse(checkOut + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function calcTotals(state: Pick<TripState, "input" | "suggestions" | "selectedStayId" | "selectedActivityIds" | "extras" | "groomFree"> & { itinerary?: Itinerary | undefined }) {
  const { input, suggestions, extras } = state;
  const people = Math.max(1, Math.floor(input.people || 1));
  const nights = nightsBetween(input.checkIn, input.checkOut);
  const days = Math.max(1, nights);
  const stay = userStays(suggestions.stays).find((s) => s.id === state.selectedStayId);
  const lodging = stay ? stayCost(stay, nights) : 0;
  const activities = suggestions.activities
    .filter((a) => plannedActivityIds(state).includes(a.id))
    .reduce((sum, a) => sum + a.costPerPerson, 0) * people;
  const food = extras.foodPerPersonPerDay * days * people;
  const drinks = extras.drinksPerPersonPerDay * days * people;
  const transport = extras.transportPerPerson * people;
  const total = lodging + activities + food + drinks + transport;
  const payers = state.groomFree && people > 1 ? people - 1 : people;
  return { nights, people, lodging, activities, food, drinks, transport, total, perPerson: total / payers, payers };
}

export function flightLink(origin: Origin, input: TripInput): string {
  const depart = input.departDate || input.checkIn;
  const ret = input.returnDate || input.checkOut;
  const q = `Flights from ${origin.city} to ${input.destination} on ${depart} returning ${ret} for ${origin.travelers} passenger${origin.travelers === 1 ? "" : "s"}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}

export const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

/** Plain-text picture of the current trip, handed to the assistant so it can talk about real numbers. */
export function describeTrip(state: TripState): string {
  const t = calcTotals(state);
  const listings = userStays(state.suggestions.stays);
  const stay = listings.find((s) => s.id === state.selectedStayId);
  const listed = (s: Stay) => `${s.name} (${s.bedrooms ?? "?"} bedrooms, ${s.beds ?? "?"} beds, ${s.totalPrice ? `${usd(s.totalPrice)} total` : `${usd(s.nightlyPrice)}/night`}, price entered by the group)`;
  const planned = plannedActivityIds(state);
  const picked = state.suggestions.activities.filter((a) => planned.includes(a.id));
  const others = listings.filter((s) => s.id !== state.selectedStayId);
  const unpicked = state.suggestions.activities.filter((a) => !planned.includes(a.id));
  return [
    `Trip type: ${tripTypeLabel(state.input.tripType)}`,
    `Destination: ${state.input.destination}`,
    `Dates: ${state.input.checkIn} to ${state.input.checkOut} (${t.nights} nights)`,
    `People: ${t.people}`,
    state.input.vibe ? `Vibe: ${state.input.vibe}` : "",
    `Personalization: ${personalizationContext(state.input)}`,
    state.input.budget ? `Budget per person: ${usd(state.input.budget)}` : "",
    state.input.origins?.length
      ? `Flying from: ${state.input.origins.map((o) => `${o.city} (${o.travelers})`).join(", ")}; depart ${state.input.departDate || state.input.checkIn}, return ${state.input.returnDate || state.input.checkOut}`
      : "",
    `Selected stay: ${stay ? listed(stay) : "none yet"}`,
    `Selected activities: ${picked.length ? picked.map((a) => `${a.name} (${a.category}, ${usd(a.costPerPerson)}/person)`).join(", ") : "none yet"}`,
    `Extras: food ${usd(state.extras.foodPerPersonPerDay)}/person/day, drinks ${usd(state.extras.drinksPerPersonPerDay)}/person/day, transport ${usd(state.extras.transportPerPerson)}/person`,
    `Free share toggle: ${state.groomFree ? "on" : "off"}`,
    `Totals: stay ${usd(t.lodging)}, activities ${usd(t.activities)}, food ${usd(t.food)}, drinks ${usd(t.drinks)}, transport ${usd(t.transport)} — grand total ${usd(t.total)}, per person ${usd(t.perPerson)} across ${t.payers} payer${t.payers === 1 ? "" : "s"}`,
    `Other listings the group added: ${others.map(listed).join("; ") || "none"}`,
    `Activities not picked yet: ${unpicked.map((a) => `${a.name} (${a.category}, ${usd(a.costPerPerson)}/person)`).join("; ") || "none"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Take an activity off the itinerary wherever it is. */
export function removeFromItinerary(it: Itinerary, id: string): Itinerary {
  const next: Itinerary = {};
  for (const [k, ids] of Object.entries(it)) next[k] = ids.filter((x) => x !== id);
  return next;
}

/** Put an activity in a slot (moving it if already placed). index defaults to the end. */
export function placeActivity(it: Itinerary, id: string, key: string, index?: number): Itinerary {
  const next = removeFromItinerary(it, id);
  const list = [...(next[key] ?? [])];
  const at = index === undefined || index < 0 || index > list.length ? list.length : index;
  list.splice(at, 0, id);
  next[key] = list;
  return next;
}

/** Range-calendar click rule: at least 1 night; a click on/before check-in starts over. */
export function pickTripDate(range: { from: string; to: string }, day: string): { from: string; to: string } {
  if (!range.from || day <= range.from) return { from: day, to: "" };
  return { from: range.from, to: day };
}
