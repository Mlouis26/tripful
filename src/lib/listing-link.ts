// Reading a pasted listing link. Pure and client-safe: host rules, address rules and the page parser.
// Only what a link preview reads is used: og:title, og:description, JSON-LD and the link's own query. Nothing is guessed.
import type { ListingForm, TripInput } from "./trip";

export type ListingSite = "Airbnb" | "Vrbo" | "Booking.com";

// Airbnb's own country sites. A pattern like airbnb.* would also match domains anyone can register.
const AIRBNB_TLDS = new Set([
  "com", "ca", "co.uk", "ie", "com.au", "co.nz", "de", "fr", "es", "it", "nl", "pt", "be", "at", "ch", "dk", "se", "no", "fi", "pl", "cz", "gr",
  "com.br", "mx", "com.ar", "cl", "com.co", "co.in", "jp", "co.kr", "com.sg", "com.tr", "ae",
]);

/** The supported site a link belongs to, or null. https only, standard port, no credentials in the link. */
export function listingSite(raw: string): ListingSite | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "vrbo.com") return "Vrbo";
  if (host === "booking.com") return "Booking.com";
  const airbnb = /^(?:[a-z]{2}\.)?airbnb\.([a-z.]+)$/.exec(host);
  return airbnb?.[1] && AIRBNB_TLDS.has(airbnb[1]) ? "Airbnb" : null;
}

function v4Blocked(ip: string): boolean {
  const p = ip.split(".").map((x) => (/^\d{1,3}$/.test(x) ? Number(x) : NaN));
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n > 255)) return true;
  const [a = 0, b = 0, c = 0] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
}

/** True for anything that is not a public internet address: private, loopback, link-local, shared, reserved, multicast or unreadable. */
export function isBlockedAddress(ip: string): boolean {
  const s = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!s.includes(":")) return v4Blocked(s);
  let text = s;
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const o = (dotted[2] ?? "").split(".").map(Number);
    if (o.length !== 4 || o.some((n) => !(n >= 0 && n <= 255))) return true;
    text = `${dotted[1]}${(((o[0] ?? 0) << 8) | (o[1] ?? 0)).toString(16)}:${(((o[2] ?? 0) << 8) | (o[3] ?? 0)).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return true;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return true;
  const g = [...head, ...Array.from({ length: fill }, () => "0"), ...tail].map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  if (g.length !== 8 || g.some((n) => Number.isNaN(n))) return true;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  const embedded = `${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0) {
    if (g5 === 0xffff) return v4Blocked(embedded); // IPv4-mapped
    return true; // unspecified, loopback and the old IPv4-compatible range
  }
  if (g0 === 0x64 && g1 === 0xff9b) return v4Blocked(embedded); // NAT64
  return (g0 & 0xfe00) === 0xfc00 // unique local
    || (g0 & 0xffc0) === 0xfe80 // link-local
    || (g0 & 0xffc0) === 0xfec0 // old site-local
    || (g0 & 0xff00) === 0xff00 // multicast
    || (g0 === 0x2001 && g1 === 0xdb8); // documentation
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (v: string | null): v is string => !!v && DAY.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));

export type LinkQuery = { checkIn?: string; checkOut?: string; guests?: number };

/** Dates and guests carried by the link itself. Works without fetching anything. */
export function linkQuery(raw: string): LinkQuery {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return {}; }
  const first = (...keys: string[]) => keys.map((k) => u.searchParams.get(k)).find((v) => v != null && v !== "") ?? null;
  const checkIn = first("checkin", "check_in", "chkin", "startDate");
  const checkOut = first("checkout", "check_out", "chkout", "endDate");
  const guestsText = first("adults", "guests", "group_adults");
  const guests = guestsText && /^\d{1,3}$/.test(guestsText) ? Number(guestsText) : 0;
  return {
    ...(validDay(checkIn) ? { checkIn } : {}),
    ...(validDay(checkOut) ? { checkOut } : {}),
    ...(guests >= 1 && guests <= 200 ? { guests } : {}),
  };
}

const short = (iso: string, year: boolean) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const dateRangeLabel = (a: string, b: string) => `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`;

/** Warning when the link was opened for other dates than the trip; null when it matches or carries no full date range. */
export function linkDatesWarning(raw: string, trip: Pick<TripInput, "checkIn" | "checkOut">): string | null {
  const q = linkQuery(raw);
  if (!q.checkIn || !q.checkOut || q.checkOut < q.checkIn) return null;
  if (q.checkIn === trip.checkIn && q.checkOut === trip.checkOut) return null;
  return `This link is for ${dateRangeLabel(q.checkIn, q.checkOut)}; your trip is ${dateRangeLabel(trip.checkIn, trip.checkOut)}. Check that the price covers your dates.`;
}

export type ListingFacts = {
  name?: string;
  bedrooms?: number;
  beds?: number;
  /** Only when the page states a USD price with its unit and the link carries the dates it applies to. */
  price?: { amount: number; per: "night" | "total" };
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", middot: "·" };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
const tidy = (s: string) => decode(s).replace(/\s+/g, " ").trim();

function metaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
    const key = attr("property") ?? attr("name");
    const content = attr("content");
    const k = (key?.[1] ?? key?.[2] ?? "").toLowerCase();
    if (k && content && !(k in out)) out[k] = tidy(content[1] ?? content[2] ?? "");
  }
  return out;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

function jsonLdNodes(html: string): Json[] {
  const nodes: Json[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 6) return;
    if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
    else if (isObj(v)) {
      nodes.push(v);
      for (const key of ["@graph", "containsPlace", "mainEntity", "itemOffered"]) walk(v[key], depth + 1);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1] ?? ""), 0); } catch { /* malformed or cut-off block: ignored */ }
  }
  return nodes;
}

const PLACE_TYPES = new Set(["vacationrental", "lodgingbusiness", "hotel", "hostel", "motel", "resort", "bedandbreakfast", "apartment", "house", "singlefamilyresidence", "accommodation", "suite", "room"]);
const typesOf = (n: Json): string[] => (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]).filter((t): t is string => typeof t === "string").map((t) => t.toLowerCase());
const wholeNumber = (v: unknown, min: number, max: number): number | undefined => {
  const raw = isObj(v) ? v["value"] : v;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

/** "Home in Austin · ★4.95 · 3 bedrooms · 4 beds · 2 baths": the summary line Airbnb puts in og:title. */
function countsFromSummary(text: string): { bedrooms?: number; beds?: number } {
  const parts = text.split("·").map((p) => p.trim());
  if (parts.length < 3) return {};
  const out: { bedrooms?: number; beds?: number } = {};
  for (const p of parts) {
    const bedrooms = /^(\d{1,3}) bedrooms?$/i.exec(p);
    const beds = /^(\d{1,3}) beds?$/i.exec(p);
    if (bedrooms) out.bedrooms = Number(bedrooms[1]);
    else if (/^studio$/i.test(p)) out.bedrooms = 0;
    else if (beds) out.beds = Number(beds[1]);
  }
  return out;
}

/** Reads what a link preview would read from a listing page. Fields that are not clearly there are left out. */
export function parseListingPage(html: string, url: string): ListingFacts {
  const site = listingSite(url);
  const meta = metaTags(html);
  const ogTitle = meta["og:title"] ?? "";
  const ogDescription = meta["og:description"] ?? "";
  const nodes = jsonLdNodes(html);
  const places = nodes.filter((n) => typesOf(n).some((t) => PLACE_TYPES.has(t)));
  const facts: ListingFacts = {};

  const ldName = [...places, ...nodes.filter((n) => typesOf(n).includes("product"))].map((n) => n["name"]).find((v): v is string => typeof v === "string" && tidy(v).length > 0);
  const summary = ogTitle.split("·").length >= 3; // Airbnb: og:title is a summary line and og:description is the name
  let name = ldName ? tidy(ldName) : "";
  if (!name && site === "Airbnb" && summary) name = ogDescription;
  if (!name && ogTitle && !summary) {
    name = ogTitle;
    if (site === "Vrbo") name = name.replace(/\s*\|\s*Vrbo$/i, "").replace(/\s+-\s+[^-|]{1,60}$/, "");
    if (site === "Airbnb") name = name.replace(/\s+-\s+Airbnb$/i, "");
    if (site === "Booking.com") name = name.replace(/^[★☆\s]+/, "");
  }
  name = name.trim();
  if (name) facts.name = name.length > 120 ? name.slice(0, 120).trim() : name;

  const counts = { ...countsFromSummary(ogDescription), ...countsFromSummary(ogTitle) };
  const ldBedrooms = places.map((n) => wholeNumber(n["numberOfBedrooms"], 0, 100)).find((n) => n !== undefined);
  const ldBeds = places.map((n) => {
    const direct = wholeNumber(n["numberOfBeds"], 1, 200);
    if (direct !== undefined) return direct;
    const beds = (Array.isArray(n["bed"]) ? n["bed"] : [n["bed"]]).filter(isObj).map((b) => wholeNumber(b["numberOfBeds"], 1, 200));
    return beds.length && beds.every((b) => b !== undefined) ? beds.reduce<number>((s, b) => s + (b ?? 0), 0) : undefined;
  }).find((n) => n !== undefined);
  const bedrooms = ldBedrooms ?? counts.bedrooms;
  const beds = ldBeds ?? counts.beds;
  if (bedrooms !== undefined && bedrooms <= 100) facts.bedrooms = bedrooms;
  if (beds !== undefined && beds >= 1 && beds <= 200) facts.beds = beds;

  // A price is only taken when it is unambiguous: a number in USD, with its unit, for dates the link itself carries.
  const q = linkQuery(url);
  if (q.checkIn && q.checkOut && q.checkOut > q.checkIn) {
    for (const n of places) {
      for (const offer of (Array.isArray(n["offers"]) ? n["offers"] : [n["offers"]]).filter(isObj)) {
        const spec = isObj(offer["priceSpecification"]) ? offer["priceSpecification"] : offer;
        const amount = typeof spec["price"] === "number" ? spec["price"] : typeof spec["price"] === "string" && /^\d+(\.\d+)?$/.test(spec["price"]) ? Number(spec["price"]) : NaN;
        const unit = String(spec["unitCode"] ?? spec["unitText"] ?? "").toLowerCase();
        const per = unit === "day" || unit === "night" || unit === "per night" ? "night" : unit === "stay" || unit === "total" ? "total" : null;
        if (!facts.price && per && (spec["priceCurrency"] ?? offer["priceCurrency"]) === "USD" && amount > 0 && amount <= 1000000) facts.price = { amount, per };
      }
    }
  }
  return facts;
}

/** The page's own canonical address, when it names another page on the same site (Vrbo drops its preview tags on links with dates). */
export function canonicalLink(html: string, url: string): string | null {
  const tag = (html.match(/<link\b[^>]*>/gi) ?? []).find((t) => /\brel\s*=\s*["']canonical["']/i.test(t));
  const href = tag ? /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag) : null;
  if (!href) return null;
  try {
    const next = new URL(decode(href[1] ?? href[2] ?? ""), url);
    const now = new URL(url);
    return listingSite(next.href) && listingSite(next.href) === listingSite(url) && next.href !== now.href ? next.href : null;
  } catch { return null; }
}

export const hasFacts = (f: ListingFacts) => f.name !== undefined || f.bedrooms !== undefined || f.beds !== undefined || f.price !== undefined;

/** Fills only the fields the user has left empty, and reports which ones were filled. */
export function fillListingForm(form: ListingForm, facts: ListingFacts): { form: ListingForm; filled: (keyof ListingForm)[] } {
  const next = { ...form };
  const filled: (keyof ListingForm)[] = [];
  if (facts.name && !form.name.trim()) { next.name = facts.name; filled.push("name"); }
  if (facts.bedrooms !== undefined && !form.bedrooms.trim()) { next.bedrooms = String(facts.bedrooms); filled.push("bedrooms"); }
  if (facts.beds !== undefined && !form.beds.trim()) { next.beds = String(facts.beds); filled.push("beds"); }
  if (facts.price && !form.price.trim()) { next.price = String(facts.price.amount); next.priceType = facts.price.per; filled.push("price"); }
  return { form: next, filled };
}

export type ListingLookup =
  | { status: "ok"; facts: ListingFacts }
  | { status: "blocked" | "nothing" | "not-found" | "unsupported" | "limited" | "failed" };

const fieldLabel = (field: keyof ListingForm) => field === "name" ? "name" : field === "price" ? "price" : field === "bedrooms" ? "bedrooms" : field === "beds" ? "beds" : "";

/** What the link supplied and which required details still need a person to enter them. */
export function lookupMessage(result: ListingLookup, _site: ListingSite | null, filled: (keyof ListingForm)[], form: ListingForm): string {
  if (result.status === "limited") return "That's a lot of links in a short time. Wait a few minutes, or fill in the details yourself.";
  if (result.status !== "ok" || (!filled.length && !hasFacts(result.facts))) return "We can't read details from this site. Enter them below from the listing page.";
  const supplied = filled.map(fieldLabel).filter(Boolean);
  const missing = (["name", "price", "bedrooms", "beds"] as const).filter((field) => !form[field].trim());
  const first = `Filled in: ${supplied.length ? supplied.join(", ") : "nothing new"}.`;
  const second = `Still needed: ${missing.length ? missing.join(", ") : "nothing"}.`;
  if (!missing.length) return `${first} ${second} Check the details against the listing page.`;
  const instruction = missing.includes("price") ? "Copy the price from the listing page." : "Copy the missing details from the listing page.";
  return `${first} ${second} ${instruction}`;
}

/** A modest cap per visitor: lookups allowed in each rolling window. */
export const LOOKUP_LIMIT = 10;
export const LOOKUP_WINDOW_MS = 10 * 60 * 1000;
export const lookupAllowed = (recent: number) => recent < LOOKUP_LIMIT;
