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
};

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

export type Stay = {
  id: string;
  type: "airbnb" | "hotel";
  name: string;
  neighborhood: string;
  nightlyPrice: number;
  whyItFits: string;
  sleeps: number;
};

export type Activity = {
  id: string;
  name: string;
  category: string;
  costPerPerson: number;
  description: string;
};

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
  extras: Extras;
  groomFree: boolean;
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

export function calcTotals(state: Pick<TripState, "input" | "suggestions" | "selectedStayId" | "selectedActivityIds" | "extras" | "groomFree">) {
  const { input, suggestions, extras } = state;
  const people = Math.max(1, Math.floor(input.people || 1));
  const nights = nightsBetween(input.checkIn, input.checkOut);
  const days = Math.max(1, nights);
  const stay = suggestions.stays.find((s) => s.id === state.selectedStayId);
  const lodging = stay ? stay.nightlyPrice * nights : 0;
  const activities = suggestions.activities
    .filter((a) => state.selectedActivityIds.includes(a.id))
    .reduce((sum, a) => sum + a.costPerPerson, 0) * people;
  const food = extras.foodPerPersonPerDay * days * people;
  const drinks = extras.drinksPerPersonPerDay * days * people;
  const transport = extras.transportPerPerson * people;
  const total = lodging + activities + food + drinks + transport;
  const payers = state.groomFree && people > 1 ? people - 1 : people;
  return { nights, people, lodging, activities, food, drinks, transport, total, perPerson: total / payers, payers };
}

export function stayLink(stay: Stay, input: TripInput): string {
  const where = `${stay.neighborhood}, ${input.destination}`;
  if (stay.type === "airbnb") {
    const p = new URLSearchParams({ checkin: input.checkIn, checkout: input.checkOut, adults: String(input.people) });
    return `https://www.airbnb.com/s/${encodeURIComponent(where)}/homes?${p}`;
  }
  const p = new URLSearchParams({
    ss: `${stay.name}, ${where}`,
    checkin: input.checkIn,
    checkout: input.checkOut,
    group_adults: String(input.people),
    no_rooms: String(Math.max(1, Math.ceil(input.people / 2))),
  });
  return `https://www.booking.com/searchresults.html?${p}`;
}

export function flightLink(origin: Origin, input: TripInput): string {
  const depart = input.departDate || input.checkIn;
  const ret = input.returnDate || input.checkOut;
  const q = `Flights from ${origin.city} to ${input.destination} on ${depart} returning ${ret} for ${origin.travelers} passenger${origin.travelers === 1 ? "" : "s"}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}

export const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
