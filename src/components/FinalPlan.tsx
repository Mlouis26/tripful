import { BedDouble, CalendarPlus, Copy, ExternalLink, Lock, Plane, Printer, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItineraryBoard } from "@/components/Itinerary";
import type { BookingRow } from "@/lib/bookings";
import { badgeFor, bookedBadges, finalStay, lastUpdated, viewerFlight, viewerShare } from "@/lib/final-plan";
import { flightStatusLabel, type FlightLeg } from "@/lib/flights";
import type { GroupView } from "@/lib/group";
import { buildTripCalendar } from "@/lib/ics";
import { isHttpUrl, timeLabel, usd, type TripState } from "@/lib/trip";
import { cn } from "@/lib/utils";

const dateLabel = (iso: string) => {
  const d = new Date(iso.slice(0, 10) + "T12:00:00Z");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-4 shadow-card print:break-inside-avoid print:border print:border-border print:shadow-none">
      <h2 className="flex items-center gap-2 text-lg font-bold">{icon}{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Pill({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{children}</span>;
}

function Leg({ label, leg }: { label: string; leg: FlightLeg }) {
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="font-semibold">{dateLabel(leg.date)}</p>
      <p className="break-words text-sm">{leg.airline}{leg.flightNumber ? ` ${leg.flightNumber}` : ""}</p>
      <p className="text-sm">
        Departs {timeLabel(leg.departTime)} · Arrives {timeLabel(leg.arriveTime)}{leg.arriveDate ? ` (${dateLabel(leg.arriveDate)})` : ""}
      </p>
    </div>
  );
}

export function FinalPlan({ g, trip, rows, url, copy }: { g: GroupView; trip: TripState; rows: BookingRow[]; url: string; copy: (text: string, msg: string) => void }) {
  const me = g.me!;
  const { input } = trip;
  const flight = viewerFlight(input, me.origin);
  const stay = finalStay(trip, rows, g.members);
  const badges = bookedBadges(rows);
  const share = viewerShare(trip, me, g.members, g.paymentSettings, g.payments);
  const updated = lastUpdated(g.bookings ?? []);

  const addToCalendar = () => {
    const text = buildTripCalendar({ trip, stay: stay?.stay, flight });
    const href = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = href;
    a.download = `${input.destination.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "trip"}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
  };

  return (
    <div data-final-plan className="mx-auto max-w-2xl space-y-4 px-4 pb-16 pt-4">
      <header>
        <p className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary-foreground"><Lock className="size-3" />Finalized</p>
        <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">{input.destination}</h2>
        <p className="text-sm text-muted-foreground">{dateLabel(input.checkIn)} to {dateLabel(input.checkOut)} · {plural(Math.max(1, Math.floor(input.people || 1)), "person").replace("persons", "people")}</p>
        {updated && <p className="text-xs text-muted-foreground">Last updated {dateLabel(updated)}</p>}
      </header>

      <div className="grid gap-2 sm:grid-cols-3">
        <Button type="button" variant="hero" className="min-h-12 rounded-full" onClick={addToCalendar}><CalendarPlus className="size-4" />Add to calendar</Button>
        <Button type="button" variant="outline" className="min-h-12 rounded-full" onClick={() => window.print()}><Printer className="size-4" />Save as PDF</Button>
        <Button type="button" variant="outline" className="min-h-12 rounded-full" onClick={() => copy(url, "Trip link copied!")}><Copy className="size-4" />Copy link</Button>
      </div>

      <Section icon={<Plane className="size-5 text-primary" />} title="Your flight">
        {flight ? (
          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-2 text-sm">From <strong>{flight.city}</strong><Pill on={flight.status === "booked"}>{flightStatusLabel[flight.status]}</Pill></p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Leg label="Outbound" leg={flight.outbound} />
              {flight.back && <Leg label="Return" leg={flight.back} />}
            </div>
          </div>
        ) : <p className="text-sm text-muted-foreground">No flight entered for your city.</p>}
      </Section>

      <Section icon={<BedDouble className="size-5 text-primary" />} title="Stay">
        {stay ? (
          <div className="space-y-2">
            <p className="break-words font-semibold">{stay.stay.name}</p>
            {(stay.stay.bedrooms != null || stay.stay.beds != null) && (
              <p className="text-sm text-muted-foreground">{[stay.stay.bedrooms != null ? plural(stay.stay.bedrooms, "bedroom") : null, stay.stay.beds != null ? plural(stay.stay.beds, "bed") : null].filter(Boolean).join(" · ")}</p>
            )}
            <p><Pill on={stay.booked}>{stay.booked ? (stay.bookedBy ? `Booked by ${stay.bookedBy}` : "Booked") : "Not booked yet"}</Pill></p>
            {isHttpUrl(stay.stay.url) && (
              <Button asChild variant="outline" className="min-h-12 w-full rounded-full sm:w-auto">
                <a href={stay.stay.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" />View listing</a>
              </Button>
            )}
          </div>
        ) : <p className="text-sm text-muted-foreground">No stay was picked.</p>}
      </Section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Day by day</h2>
        <ItineraryBoard state={trip} readOnly badge={(id) => badgeFor(badges, "activity", id)} />
      </section>

      <Section icon={<Wallet className="size-5 text-primary" />} title="Your share">
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between gap-3"><dt>Your share (before flights)</dt><dd className="font-semibold tabular-nums">{usd(share.beforeFlights)}</dd></div>
          {share.flights > 0 && <div className="flex justify-between gap-3"><dt>Flights</dt><dd className="font-semibold tabular-nums">{usd(share.flights)}</dd></div>}
          <div className="flex justify-between gap-3"><dt>Paid</dt><dd className="font-semibold tabular-nums">{usd(share.paid)}</dd></div>
          <div className="flex justify-between gap-3 border-t border-border pt-1.5 text-base"><dt className="font-bold">Left to pay</dt><dd className="font-bold tabular-nums">{usd(share.left)}</dd></div>
        </dl>
      </Section>
    </div>
  );
}
