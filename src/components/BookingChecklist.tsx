import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Plane, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { awaitingPriceApproval, bookingFlights, bookingSaveSchema, bookingSummary, canEditBooking, needsBookingPrice, type BookingRow } from "@/lib/bookings";
import { saveGroupBooking } from "@/lib/bookings.functions";
import type { GroupView } from "@/lib/group";
import type { GroupCreds } from "@/lib/group-store";
import { usd, type TripState } from "@/lib/trip";

export function BookingChecklist({ g, creds, trip, rows }: { g: GroupView; creds: GroupCreds; trip: TripState; rows: BookingRow[] }) {
  const summary = bookingSummary(trip, rows);
  const flights = bookingFlights(trip);
  return <div className="mt-4 space-y-4">
    <section className="rounded-3xl bg-card p-5 shadow-card" aria-label="Booking progress">
      <h2 className="font-display text-xl font-bold">{summary.booked} of {summary.count} booked</h2>
      <Progress className="mt-3 h-3" value={summary.count ? summary.booked / summary.count * 100 : 0} aria-label={`${summary.booked} of ${summary.count} booked`} />
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-muted-foreground">Estimated per person</dt><dd className="text-xl font-bold">{usd(summary.estimated)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Current per person</dt><dd className="text-xl font-bold">{usd(summary.current)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Difference per person</dt><dd className="text-xl font-bold">{summary.difference > 0 ? "+" : summary.difference < 0 ? "−" : ""}{usd(Math.abs(summary.difference))}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">Plan costs include unbooked estimates and covered guests. Flights are included separately in Payments.</p>
    </section>
    {summary.higher && <div role="alert" className="flex gap-2 rounded-2xl border-2 border-destructive/40 bg-destructive/10 p-4 text-sm"><AlertTriangle className="size-5 shrink-0" /><p><strong>Costs changed.</strong> The current plan is {usd(summary.difference)} per person above the estimate. Payment balances are up to date.</p></div>}
    {!rows.length && !flights.length && <p className="rounded-2xl bg-card p-5 text-muted-foreground">No locked stays, activities or entered flights to book yet.</p>}
    {rows.map((row) => <BookingCard key={`${row.kind}:${row.refId}`} row={row} g={g} creds={creds} />)}
    {flights.map((flight) => <section key={flight.id} className="rounded-2xl bg-card p-5 shadow-card" aria-label={`Flight from ${flight.city}`}>
      <h3 className="flex items-center gap-2 font-bold"><Plane className="size-4 shrink-0" />Flight from {flight.city}</h3>
      <p className="mt-2 text-sm font-semibold">{flight.label}</p>
      <p className="text-sm">{flight.pricePerPerson == null ? "No price entered" : `${usd(flight.pricePerPerson)} per person`}</p>
      <p className="mt-2 text-xs text-muted-foreground">Read-only here. Flight details are managed in Flights.</p>
    </section>)}
    <p className="text-sm text-muted-foreground">Tripful never stores confirmation codes, passenger names or ID.</p>
  </div>;
}
function BookingCard({ row, g, creds }: { row: BookingRow; g: GroupView; creds: GroupCreds }) {
  const [status, setStatus] = useState(row.status);
  const [assignee, setAssignee] = useState(row.bookedByMemberId ?? "");
  const [bookBy, setBookBy] = useState(row.bookBy ?? "");
  const [price, setPrice] = useState(row.pricePerPerson == null ? "" : String(row.pricePerPerson));
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (dirty) return;
    setStatus(row.status); setAssignee(row.bookedByMemberId ?? "");
    setBookBy(row.bookBy ?? ""); setPrice(row.pricePerPerson == null ? "" : String(row.pricePerPerson));
  }, [dirty, row.status, row.bookedByMemberId, row.bookBy, row.pricePerPerson]);
  const save = useServerFn(saveGroupBooking);
  const qc = useQueryClient();
  const mutation = useMutation({ mutationFn: save, onSuccess: async () => {
    setError(""); toast.success("Booking saved");
    await qc.invalidateQueries({ queryKey: ["group", g.id] });
    setDirty(false);
  }, onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save this booking.") });
  const editable = canEditBooking(g.me, row, g.status === "finalized");
  const name = g.members.find((m) => m.id === row.bookedByMemberId)?.name ?? "the organizer";
  const isOrg = !!g.me?.isOrganizer;
  const pending = awaitingPriceApproval(row);
  const approve = () => {
    // Approves exactly what is saved, not unsaved edits in the form.
    const parsed = bookingSaveSchema.safeParse({ ...creds, kind: row.kind, refId: row.refId, status: row.status, bookedByMemberId: row.bookedByMemberId, bookBy: row.bookBy, pricePerPerson: row.pricePerPerson });
    if (!parsed.success) { setError("Couldn't approve this price. Save the booking instead."); return; }
    setError(""); mutation.mutate({ data: parsed.data });
  };
  const pendingNote = pending && <div className="mt-3 rounded-2xl border-2 border-primary/40 bg-primary/5 p-3 text-sm">
    {isOrg
      ? <><p><strong>{name} entered {usd(row.pricePerPerson ?? 0)} per person.</strong> Check it against the booking. The estimate is used until you approve it.</p>
        <Button type="button" className="mt-2 min-h-11 rounded-full" disabled={mutation.isPending} onClick={approve}><Check className="size-4" />Approve price</Button></>
      : <p><strong>Waiting for the organizer to approve {usd(row.pricePerPerson ?? 0)} per person.</strong> The estimate is used until then.</p>}
  </div>;
  const form = <form className="mt-4 space-y-3" onSubmit={(e) => {
    e.preventDefault();
    const parsed = bookingSaveSchema.safeParse({ ...creds, kind: row.kind, refId: row.refId, status, bookedByMemberId: assignee, bookBy: bookBy || null, pricePerPerson: price.trim() === "" ? null : Number(price) });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your booking details."); return; }
    setError(""); mutation.mutate({ data: parsed.data });
  }}>
    <fieldset disabled={mutation.isPending} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="min-w-0 text-sm font-semibold">Status
        <select className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3" value={status} onChange={(e) => { setDirty(true); setStatus(e.target.value as BookingRow["status"]); }}>
          <option value="not_booked">Not booked</option><option value="booked">Booked</option>
        </select>
      </label>
      <label className="min-w-0 text-sm font-semibold">Booked by
        {g.me?.isOrganizer ? <select className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3" value={assignee} onChange={(e) => { setDirty(true); setAssignee(e.target.value); }}>
          {g.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.isOrganizer ? " (organizer)" : ""}</option>)}
        </select> : <span className="mt-1 flex h-11 items-center font-normal">{name}</span>}
      </label>
      <label className="min-w-0 text-sm font-semibold">Book by (optional)<Input className="mt-1 h-11 min-w-0 w-full" type="date" value={bookBy} onChange={(e) => { setDirty(true); setBookBy(e.target.value); }} /></label>
      {status === "booked" && <label className="min-w-0 text-sm font-semibold">Real price per person<Input className="mt-1 h-11" inputMode="decimal" type="number" min="0" max="10000000" step="any" value={price} onChange={(e) => { setDirty(true); setPrice(e.target.value); }} /><span className="mt-1 block text-xs font-normal text-muted-foreground">Before covering anyone else's share. Blank keeps the estimate.{!isOrg && " The organizer approves it before it changes anyone's share."}</span></label>}
    </fieldset>
    {status === "booked" && !price.trim() && <p className="text-sm font-semibold">Add the price.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button className="min-h-11 rounded-full" type="submit" disabled={mutation.isPending}><Save className="size-4" />{mutation.isPending ? "Saving…" : "Save booking"}</Button>
  </form>;
  return <section aria-label={row.label} className="min-w-0 rounded-2xl bg-card p-5 shadow-card">
    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{row.kind === "stay" ? "Stay" : "Activity"}</p>
    <h3 className="mt-1 font-display text-lg font-bold">{row.label}</h3>
    {row.needsReview ? <p className="mt-2 text-sm font-semibold">Needs review — this pick is no longer locked. Booking details are kept but excluded from totals.</p> : <p className="mt-2 flex items-center gap-1 text-sm font-semibold">{row.status === "booked" && <Check className="size-4" />}{row.status === "booked" ? "Booked" : "Not booked"}</p>}
    {pendingNote}
    {editable ? form : <div className="mt-3 space-y-1 text-sm">
      <p>{row.status === "booked" ? `Booked by ${name}` : `${name} is booking this`}</p>
      {row.bookBy && <p>Book by {row.bookBy}</p>}
      {row.status === "booked" && row.pricePerPerson != null && <p>{usd(row.pricePerPerson)} per person</p>}
      {needsBookingPrice(row) && <p className="font-semibold">Add the price.</p>}
      <p className="text-xs text-muted-foreground">Read-only for you.</p>
    </div>}
  </section>;
}
