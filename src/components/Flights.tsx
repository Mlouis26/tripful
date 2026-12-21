import { useState } from "react";
import { AlertTriangle, Check, ExternalLink, Pencil, Plane, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TimeSelect, planDayLabel } from "@/components/SetPlans";
import { cn } from "@/lib/utils";
import { flightLink, timeLabel, usd, type TripInput, type TripState } from "@/lib/trip";
import {
  buildFlight, emptyFlightForm, flightRows, flightStatusLabel, flightToForm, flightTotals, flightsOutsideTrip, upsertFlight,
  type FlightField, type FlightForm, type FlightFormErrors, type FlightLeg, type FlightStatus, type LegForm, type SavedFlight,
} from "@/lib/flights";

const NO_ID_NOTE = "Tripful never needs confirmation codes, passenger names or any ID. Please leave them out.";
const LOOKING_NOTE = "Google Flights can't send results back to Tripful, so add the flight you picked here.";
type Editing = { city: string; travelers: number; status: FlightStatus; existing: SavedFlight | undefined };

function legLine(l: FlightLeg) {
  return `${planDayLabel(l.date)} · ${l.airline}${l.flightNumber ? ` ${l.flightNumber}` : ""} · ${timeLabel(l.departTime)} → ${timeLabel(l.arriveTime)}${l.arriveDate ? ` (${planDayLabel(l.arriveDate)})` : ""}`;
}

/** Flights are only ever what a person typed in: booked, or picked and not booked yet. */
export function FlightsSection({ state, readOnly, update, optionActions }: {
  state: TripState; readOnly?: boolean | undefined;
  update: (fn: (s: TripState) => TripState) => void;
  /** The existing "Select flight option" and group-vote buttons for a departure city. */
  optionActions: (optionId: string, city: string) => React.ReactNode;
}) {
  const { input } = state;
  const rows = flightRows(input);
  const outside = flightsOutsideTrip(input);
  const totals = flightTotals(input);
  const [choice, setChoice] = useState<Record<string, FlightStatus | "looking">>({});
  const [editing, setEditing] = useState<Editing | null>(null);
  if (!rows.length) return null;
  const priced = rows.filter((r) => r.flight?.pricePerPerson != null);
  const save = (flight: SavedFlight) => { update((s) => ({ ...s, input: { ...s.input, flights: upsertFlight(s.input.flights, flight) } })); setEditing(null); };
  const remove = (city: string) => update((s) => ({ ...s, input: { ...s.input, flights: (s.input.flights ?? []).filter((f) => f.city !== city) } }));

  return (
    <section id="flights" tabIndex={-1} className="mx-auto mt-10 max-w-5xl scroll-mt-4 px-4 outline-hidden">
      <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Plane className="size-5" />Flights</h2>
      {outside.length > 0 && (
        <div role="alert" className="mt-4 rounded-2xl border-2 border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-destructive"><AlertTriangle className="size-4 shrink-0" />{outside.length === 1 ? "A saved flight is" : "Some saved flights are"} outside the trip dates</p>
          <p className="mt-1 text-muted-foreground">Nothing was removed. Check {outside.map((x) => `the ${x.legs.join(" and ")} flight from ${x.flight.city}`).join("; ")} against {input.checkIn} → {input.checkOut}.</p>
        </div>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => {
          const mode = choice[r.city] ?? (r.flight?.status === "booked" ? "booked" : "looking");
          const isOutside = outside.find((x) => x.flight.city === r.city);
          return (
            <div key={r.optionId ?? r.city} className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-card">
              <div>
                <h3 className="break-words font-semibold">{r.city} → {input.destination}</h3>
                <p className="text-sm text-muted-foreground">
                  {r.travelers} traveler{r.travelers === 1 ? "" : "s"} · {input.departDate || input.checkIn} → {input.returnDate || input.checkOut}
                  {!r.origin && " · no longer one of the departure cities"}
                </p>
              </div>

              {!readOnly && (
                <div role="radiogroup" aria-label={`Flight from ${r.city}`} className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1 text-sm">
                  {([["booked", "Already booked"], ["looking", "Still looking"]] as const).map(([k, label]) => (
                    <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setChoice((c) => ({ ...c, [r.city]: k }))}
                      className={cn("min-h-11 rounded-full px-3 font-semibold", mode === k ? "bg-card shadow-card" : "text-muted-foreground")}>
                      {mode === k && <Check className="mr-1 inline size-4" aria-hidden="true" />}{label}
                    </button>
                  ))}
                </div>
              )}

              {r.flight ? (
                <FlightCard flight={r.flight} outside={!!isOutside} readOnly={readOnly}
                  onEdit={() => setEditing({ city: r.city, travelers: r.travelers, status: r.flight!.status, existing: r.flight })}
                  onRemove={() => remove(r.city)} />
              ) : (
                <p className="text-sm text-muted-foreground">No flight added yet{readOnly ? "." : ", so this city's cost is still an estimate."}</p>
              )}

              {!readOnly && mode === "booked" && r.flight?.status !== "booked" && (
                <Button type="button" className="min-h-11 rounded-full" onClick={() => setEditing({ city: r.city, travelers: r.travelers, status: "booked", existing: r.flight })}>
                  {r.flight ? <><Check className="size-4" />Mark as booked</> : <><Plus className="size-4" />Add your booked flight</>}
                </Button>
              )}
              {mode === "looking" && r.origin && (
                <div className="grid gap-2">
                  {!readOnly && <p className="text-sm text-muted-foreground">{LOOKING_NOTE}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" className="min-h-11 rounded-full">
                      <a href={flightLink(r.origin, input)} target="_blank" rel="noreferrer">
                        Search flights<ExternalLink className="size-4" /><span className="sr-only">(opens Google Flights in a new tab)</span>
                      </a>
                    </Button>
                    {!readOnly && !r.flight && (
                      <Button type="button" className="min-h-11 rounded-full" onClick={() => setEditing({ city: r.city, travelers: r.travelers, status: "selected", existing: undefined })}>
                        <Plus className="size-4" />I picked a flight
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {r.optionId && <div className="flex flex-wrap gap-2 [&_a]:min-h-11 [&_button]:min-h-11">{optionActions(r.optionId, r.city)}</div>}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {priced.length
          ? <><strong className="text-foreground">Flights you entered: {usd(totals.entered)}</strong> for {priced.reduce((n, r) => n + r.travelers, 0)} traveler{priced.reduce((n, r) => n + r.travelers, 0) === 1 ? "" : "s"} ({priced.length} of {rows.length} {rows.length === 1 ? "city" : "cities"}). </>
          : "No flight prices entered yet. "}
        Flights aren't part of the trip total below. They're added to each person's share in a group's Payments tab, where a city without an entered price uses an estimate.
      </p>
      {!readOnly && <FlightDialog target={editing} input={input} onSave={save} onClose={() => setEditing(null)} />}
    </section>
  );
}

function FlightCard({ flight, outside, readOnly, onEdit, onRemove }: { flight: SavedFlight; outside: boolean; readOnly?: boolean | undefined; onEdit: () => void; onRemove: () => void }) {
  const booked = flight.status === "booked";
  return (
    <div className={cn("rounded-xl border-2 p-3", booked ? "border-primary/50 bg-primary/5" : "border-dashed border-border")}>
      <p className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide", booked ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
        {booked && <Check className="size-3.5" aria-hidden="true" />}{flightStatusLabel[flight.status]}
      </p>
      <dl className="mt-2 grid gap-1 text-sm">
        <div><dt className="inline font-semibold">Outbound: </dt><dd className="inline break-words">{legLine(flight.outbound)}</dd></div>
        <div><dt className="inline font-semibold">Return: </dt><dd className="inline break-words">{flight.back ? legLine(flight.back) : "not added yet"}</dd></div>
      </dl>
      <p className="mt-2 text-sm text-muted-foreground">
        {flight.pricePerPerson != null
          ? <><strong className="text-foreground">{usd(flight.pricePerPerson)} per person</strong> · {flight.travelers} traveler{flight.travelers === 1 ? "" : "s"} · {usd(flight.pricePerPerson * flight.travelers)} total · price as entered</>
          : <>{flight.travelers} traveler{flight.travelers === 1 ? "" : "s"} · no price entered, so the cost is still an estimate</>}
      </p>
      {outside && <p role="alert" className="mt-2 flex items-start gap-1 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />A date on this flight is outside your trip dates.</p>}
      {!readOnly && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={onEdit}><Pencil className="size-4" />Edit flight</Button>
          <Button type="button" variant="ghost" className="min-h-11 rounded-full text-destructive" onClick={onRemove}><Trash2 className="size-4" />Remove</Button>
        </div>
      )}
    </div>
  );
}

function FlightDialog({ target, input, onSave, onClose }: { target: Editing | null; input: TripInput; onSave: (f: SavedFlight) => void; onClose: () => void }) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{target?.status === "booked" ? "Your booked flight" : "The flight you picked"}{target ? ` from ${target.city}` : ""}</DialogTitle>
          <DialogDescription>
            {target?.status === "booked" ? "Copy the details from your booking. It's saved as “Booked”." : "Copy the details from Google Flights. It's saved as “Selected, not booked yet”."}
          </DialogDescription>
        </DialogHeader>
        {target && <FlightFormFields key={`${target.city}:${target.status}`} target={target} input={input} onSave={onSave} onCancel={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function FlightFormFields({ target, input, onSave, onCancel }: { target: Editing; input: TripInput; onSave: (f: SavedFlight) => void; onCancel: () => void }) {
  const [f, setF] = useState<FlightForm>(() => (target.existing ? flightToForm(target.existing, input) : emptyFlightForm(input, target.travelers)));
  const [errors, setErrors] = useState<FlightFormErrors>({});
  const clear = (...keys: FlightField[]) => setErrors((e) => { const next = { ...e }; keys.forEach((k) => { delete next[k]; }); return next; });
  const setLeg = (leg: "outbound" | "back", k: keyof LegForm, v: string) => { setF((x) => ({ ...x, [leg]: { ...x[leg], [k]: v } })); clear(`${leg}.${k}`, `${leg}.arriveTime`, `${leg}.arriveDate`, "back.date"); };
  const save = () => {
    const r = buildFlight(f, { id: target.existing?.id ?? `fl${crypto.randomUUID()}`, city: target.city, status: target.status });
    if (!r.ok) {
      setErrors(r.errors);
      const first = Object.keys(r.errors)[0];
      if (first) window.requestAnimationFrame(() => document.getElementById(`flight-${first.replace(".", "-")}`)?.focus());
      return;
    }
    onSave(r.flight);
  };
  const text = (leg: "outbound" | "back", k: "airline" | "flightNumber" | "date" | "arriveDate", label: React.ReactNode, props: React.ComponentProps<typeof Input> = {}) => {
    const id = `flight-${leg}-${k}`;
    const error = errors[`${leg}.${k}`];
    return (
      <div>
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        <Input id={id} className="mt-1 h-11" value={f[leg][k]} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} onChange={(e) => setLeg(leg, k, e.target.value)} {...props} />
        {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
    );
  };
  const optional = <span className="font-normal text-muted-foreground">(optional)</span>;
  const legFields = (leg: "outbound" | "back", title: string, hint?: string) => (
    <fieldset className="grid gap-3 rounded-xl bg-muted/50 p-3">
      <legend className="px-1 text-sm font-bold">{title}</legend>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {text(leg, "date", "Date", { type: "date" })}
      {text(leg, "airline", "Airline", { maxLength: 60, placeholder: "e.g. Delta", autoComplete: "off" })}
      {text(leg, "flightNumber", <>Flight number {optional}</>, { maxLength: 8, placeholder: "e.g. DL 1234", autoComplete: "off", autoCapitalize: "characters" })}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className="text-sm font-medium">Departs</span>
          <TimeSelect id={`flight-${leg}-departTime`} label={`${title} departs`} value={f[leg].departTime} error={errors[`${leg}.departTime`]} onChange={(v) => setLeg(leg, "departTime", v)} />
        </div>
        <div>
          <span className="text-sm font-medium">Arrives</span>
          <TimeSelect id={`flight-${leg}-arriveTime`} label={`${title} arrives`} value={f[leg].arriveTime} error={errors[`${leg}.arriveTime`]} onChange={(v) => setLeg(leg, "arriveTime", v)} />
        </div>
      </div>
      {text(leg, "arriveDate", <>Arrival date, if different {optional}</>, { type: "date", min: f[leg].date || undefined })}
    </fieldset>
  );
  return (
    <div className="grid gap-4" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); save(); } }}>
      {legFields("outbound", "Outbound flight")}
      {legFields("back", "Return flight", "Leave the airline and times empty if you don't have the return yet.")}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="flight-price" className="text-sm font-medium">Price per person {optional}</label>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
            <Input id="flight-price" className="h-11 pl-7" inputMode="decimal" autoComplete="off" value={f.price} aria-invalid={!!errors.price} aria-describedby={errors.price ? "flight-price-error" : "flight-price-hint"} onChange={(e) => { setF((x) => ({ ...x, price: e.target.value })); clear("price"); }} />
          </div>
        </div>
        <div>
          <label htmlFor="flight-travelers" className="text-sm font-medium">Travelers</label>
          <Input id="flight-travelers" className="mt-1 h-11" inputMode="numeric" autoComplete="off" value={f.travelers} aria-invalid={!!errors.travelers} aria-describedby={errors.travelers ? "flight-travelers-error" : undefined} onChange={(e) => { setF((x) => ({ ...x, travelers: e.target.value })); clear("travelers"); }} />
        </div>
        <p id="flight-price-hint" className="col-span-2 text-xs text-muted-foreground">There and back, for one person. It replaces the estimate for {target.city}.</p>
        {errors.price && <p id="flight-price-error" role="alert" className="col-span-2 text-sm text-destructive">{errors.price}</p>}
        {errors.travelers && <p id="flight-travelers-error" role="alert" className="col-span-2 text-sm text-destructive">{errors.travelers}</p>}
      </div>
      <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">{NO_ID_NOTE}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 flex-1 rounded-full" onClick={save}>Save flight</Button>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
