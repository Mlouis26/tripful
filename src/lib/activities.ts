// Activity cards: links, "why this pick", tags and the "Add your own activity" form. Pure helpers only.
import { activityCostPerPerson, isHttpUrl, type Activity, type TripInput } from "./trip";

export const PRICE_NOTE = "Prices may change on the provider's site.";

/** "book" only for a link a person added or the server verified; everything else is a plain web search. */
export type BookingLink = { kind: "book"; href: string; label: "Book on provider site" } | { kind: "search"; href: string; label: "Search for options" };

export function bookingLink(a: Pick<Activity, "name" | "website">, input: Pick<TripInput, "destination">): BookingLink {
  if (isHttpUrl(a.website)) return { kind: "book", href: a.website!, label: "Book on provider site" };
  return { kind: "search", href: `https://www.google.com/search?q=${encodeURIComponent(`${a.name} ${input.destination}`.trim())}`, label: "Search for options" };
}

const STOP = new Set(["the", "and", "of", "at", "in", "on", "for", "co", "company", "inc", "llc", "tours", "tour"]);
const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean);

/** A site counts for a business only when its page or address actually names it (most of the name's distinctive words). */
export function siteMentions(business: string, html: string, host: string): boolean {
  const names = words(business).filter((w) => w.length >= 3 && !STOP.has(w));
  if (!names.length) return false;
  const page = words(html.replace(/<[^>]*>/g, " ")).join(" ");
  const squashed = page.replace(/\s/g, "") + " " + host.toLowerCase().replace(/[^a-z0-9]/g, "");
  const found = names.filter((w) => squashed.includes(w)).length;
  return found >= Math.ceil(names.length / 2) && found >= Math.min(2, names.length);
}

/** One line tying the activity to the group's own preferences. Never claims a fit the trip doesn't show. */
export function whyLine(a: Activity, input: Pick<TripInput, "interests" | "budget" | "pace">): string | null {
  if (a.source === "user" || a.source === "group") return null;
  const given = a.whyThisPick?.trim();
  if (given) return given;
  const interest = input.interests?.find((i) => [a.interest, a.category].some((x) => x?.toLowerCase() === i.toLowerCase()));
  if (interest) return `Matches your group's interest in ${interest.toLowerCase()}.`;
  if (a.durationHours && a.durationHours <= 2 && input.pace === "Relaxed") return "Short enough to suit your relaxed pace.";
  if (a.durationHours && a.durationHours <= 2 && input.pace === "Packed") return "Quick enough to fit into a packed day.";
  if (input.budget != null && a.costPerPerson === 0 && !a.costUnknown) return "Free, so it leaves your budget for everything else.";
  return null;
}

/** Who added it, from the viewer's side. */
export function activityTag(a: Pick<Activity, "source" | "suggestedBy">, viewer: { guest: boolean; mine: boolean }): string {
  if (a.source === "user") return viewer.guest ? "Added by the organizer" : "Added by you";
  if (a.source === "group") return viewer.mine ? "Added by you" : `Added by ${a.suggestedBy || "the group"}`;
  return "AI suggested";
}

export function durationLabel(hours: number | undefined): string | null {
  if (!hours || hours <= 0) return null;
  const h = Math.round(hours * 10) / 10;
  return h < 1 ? `${Math.round(hours * 60)} min` : `${h} ${h === 1 ? "hr" : "hrs"}`;
}

/** Dollars, with cents only when there are any. */
export function money(n: number): string {
  const v = Math.round((n || 0) * 100) / 100;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function priceLabel(a: Activity, people: number): string {
  if (a.costUnknown) return "Price not set";
  const pp = activityCostPerPerson(a, people);
  if (pp === 0) return "Free";
  return `${money(pp)} / person`;
}

// ---- "Add your own activity" form ----

export type ActivityForm = { name: string; link: string; price: string; priceType: "person" | "total"; duration: string; notes: string };
export type ActivityFormErrors = Partial<Record<"name" | "link" | "price" | "duration" | "notes", string>>;
export type ActivityDetails = {
  name: string; link: string | null; costPerPerson: number;
  /** Set when the person entered one price for the whole group. */
  groupTotal: number | null; durationHours: number | null; notes: string;
};
export const emptyActivityForm: ActivityForm = { name: "", link: "", price: "", priceType: "person", duration: "", notes: "" };

const cents = (n: number) => Math.round(n * 100) / 100;

export function readActivityForm(f: ActivityForm, people: number): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors } {
  const errors: ActivityFormErrors = {};
  const name = f.name.trim();
  const link = f.link.trim();
  const notes = f.notes.trim();
  const price = Number(f.price);
  const duration = Number(f.duration);
  if (!name) errors.name = "Enter a name for the activity.";
  else if (name.length > 120) errors.name = "Keep the name under 120 characters.";
  if (link && (!isHttpUrl(link) || link.length > 500)) errors.link = "Paste the full link, starting with https://";
  if (!f.price.trim()) errors.price = "Enter a price, or 0 if it's free.";
  else if (!Number.isFinite(price) || price < 0 || price > 100000) errors.price = "The price must be a number, like 45.";
  if (f.duration.trim() && (!Number.isFinite(duration) || duration <= 0 || duration > 72)) errors.duration = "Enter the length in hours, like 1.5.";
  if (notes.length > 500) errors.notes = "Keep notes under 500 characters.";
  if (Object.keys(errors).length) return { ok: false, errors };
  const total = f.priceType === "total";
  const n = Math.max(1, Math.floor(people || 1));
  return {
    ok: true,
    details: { name, link: link || null, notes, costPerPerson: total ? cents(price / n) : cents(price), groupTotal: total ? cents(price) : null, durationHours: f.duration.trim() ? duration : null },
  };
}

/** An activity a person added to their own trip. It is saved with the trip, unlike guest submissions. */
export function userActivity(d: ActivityDetails, id: string): Activity {
  return {
    id, source: "user", name: d.name, category: "Your picks", description: d.notes, notes: d.notes, costPerPerson: d.costPerPerson,
    ...(d.groupTotal != null ? { groupTotal: d.groupTotal } : {}), ...(d.link ? { website: d.link } : {}), ...(d.durationHours ? { durationHours: d.durationHours } : {}),
  };
}

export function activityToForm(a: Activity): ActivityForm {
  const total = a.groupTotal != null;
  return {
    name: a.name, link: a.website ?? "", notes: a.notes ?? a.description ?? "", duration: a.durationHours ? String(a.durationHours) : "",
    priceType: total ? "total" : "person", price: a.costUnknown ? "" : String(total ? a.groupTotal : a.costPerPerson),
  };
}
