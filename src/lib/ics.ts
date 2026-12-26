// Calendar file (.ics) for the final plan, built in the browser. Nothing here is stored or sent anywhere.
// Each event is assembled from a fixed list of fields, so confirmation codes, passenger names, ID, phone
// numbers or prices can never reach the file even if they were present on the input.
import type { FlightLeg, SavedFlight } from "./flights";
import { isHttpUrl, slots, slotKey, splitSetPlans, tripDays, type Stay, type TripState } from "./trip";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** RFC 5545 TEXT escaping: backslash, semicolon, comma and line breaks. */
export function escapeIcsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** Folds a content line at 75 bytes (UTF-8), never splitting a character; continuation lines start with a space. */
export function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) {
      out.push(cur);
      cur = " ";
      bytes = 1;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n");
}

const compactDate = (d: string) => d.replace(/-/g, "");
function nextDay(d: string): string {
  return new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
}
/** Floating local time, exactly as entered: no "Z" and no timezone. */
const floating = (d: string, t: string) => `${compactDate(d)}T${t.replace(":", "")}00`;

type CalEvent = { uid: string; summary: string; date: string; start?: string | undefined; endDate?: string | undefined; end?: string | undefined; location?: string | undefined; url?: string | undefined };

function eventLines(e: CalEvent, stamp: string): string[] {
  const timed = !!e.start && TIME.test(e.start) && !!e.end && TIME.test(e.end);
  const lines = ["BEGIN:VEVENT", `UID:${escapeIcsText(e.uid)}@tripful`, `DTSTAMP:${stamp}`];
  if (timed) lines.push(`DTSTART:${floating(e.date, e.start!)}`, `DTEND:${floating(e.endDate ?? e.date, e.end!)}`);
  else lines.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`, `DTEND;VALUE=DATE:${compactDate(nextDay(e.date))}`);
  lines.push(`SUMMARY:${escapeIcsText(e.summary)}`);
  if (e.location) lines.push(`LOCATION:${escapeIcsText(e.location)}`);
  if (e.url && isHttpUrl(e.url)) lines.push(`URL:${e.url.replace(/[\r\n]/g, "")}`);
  lines.push("END:VEVENT");
  return lines;
}

function legEvent(flight: SavedFlight, leg: FlightLeg, which: "out" | "back"): CalEvent | null {
  if (!DATE.test(leg.date)) return null;
  const name = [leg.airline, leg.flightNumber].filter(Boolean).join(" ");
  return {
    uid: `flight-${which}-${flight.id}`,
    summary: which === "out" ? `Flight from ${flight.city}: ${name}` : `Return flight to ${flight.city}: ${name}`,
    date: leg.date, start: leg.departTime, endDate: leg.arriveDate && DATE.test(leg.arriveDate) ? leg.arriveDate : leg.date, end: leg.arriveTime,
  };
}

export type TripCalendarInput = {
  trip: Pick<TripState, "input" | "suggestions" | "itinerary">;
  /** The locked stay, if any. */
  stay?: Stay | undefined;
  /** The viewer's own flight only; pass the result of `viewerFlight()`. */
  flight?: SavedFlight | undefined;
  now?: Date | undefined;
};

export function buildTripCalendar({ trip, stay, flight, now = new Date() }: TripCalendarInput): string {
  const { input } = trip;
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const events: CalEvent[] = [];
  const place = stay?.name || input.destination;
  if (DATE.test(input.checkIn)) events.push({ uid: `checkin-${input.checkIn}`, summary: `Check-in: ${place}`, date: input.checkIn, url: stay?.url });
  if (DATE.test(input.checkOut)) events.push({ uid: `checkout-${input.checkOut}`, summary: `Check-out: ${place}`, date: input.checkOut, url: stay?.url });
  for (const p of splitSetPlans(input).active) {
    events.push({ uid: `plan-${p.id}`, summary: p.name, date: p.day, start: p.start, endDate: p.endsNextDay ? nextDay(p.day) : p.day, end: p.end, location: p.place });
  }
  const it = trip.itinerary ?? {};
  tripDays(input).forEach((day, i) => {
    for (const s of slots) {
      for (const id of it[slotKey(i, s.id)] ?? []) {
        const a = trip.suggestions.activities.find((x) => x.id === id);
        // No clock time exists for these, so none is invented: an all-day entry with the slot in the title.
        if (a) events.push({ uid: `activity-${id}-${day}-${s.id}`, summary: `${s.label}: ${a.name}`, date: day });
      }
    }
  });
  if (flight) {
    const out = legEvent(flight, flight.outbound, "out");
    if (out) events.push(out);
    const back = flight.back ? legEvent(flight, flight.back, "back") : null;
    if (back) events.push(back);
  }
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tripful//Final plan//EN", "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(`${input.destination} trip`)}`,
    ...events.flatMap((e) => eventLines(e, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
