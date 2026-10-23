import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { BedDouble, Building2, Check, ExternalLink, Share2, Users, Moon, Crown, Plane } from "lucide-react";
import { toast } from "sonner";
import assistantMark from "@/assets/assistant-mark.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { saveTripSnapshot } from "@/lib/trip-store";
import { calcTotals, flightLink, stayLink, usd, tripTypeLabel, type Stay, type TripState } from "@/lib/trip";
import { saveTrip } from "@/lib/trip.functions";

export function TripPlanner({ initial, onReset }: { initial: TripState; onReset?: () => void }) {
  const [state, setState] = useState<TripState>(initial);
  const [saving, setSaving] = useState(false);
  const save = useServerFn(saveTrip);
  const t = useMemo(() => calcTotals(state), [state]);
  const { input, suggestions } = state;

  // Keep the trip readable by the assistant (and by a reload) for this browser tab.
  useEffect(() => saveTripSnapshot(state), [state]);

  const toggleActivity = (id: string) =>
    setState((s) => ({
      ...s,
      selectedActivityIds: s.selectedActivityIds.includes(id)
        ? s.selectedActivityIds.filter((x) => x !== id)
        : [...s.selectedActivityIds, id],
    }));

  const setExtra = (k: keyof TripState["extras"], v: string) =>
    setState((s) => ({ ...s, extras: { ...s.extras, [k]: Math.max(0, Number(v) || 0) } }));

  async function share() {
    setSaving(true);
    try {
      const { id } = await save({ data: state });
      const url = `${window.location.origin}/trip/${id}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Share link copied!", { description: url });
      } catch {
        toast.success("Trip saved", { description: url });
      }
      window.history.replaceState(null, "", `/trip/${id}`);
    } catch {
      toast.error("Couldn't save the trip. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const airbnbs = suggestions.stays.filter((s) => s.type === "airbnb");
  const hotels = suggestions.stays.filter((s) => s.type === "hotel");

  return (
    <div className="pb-48">
      <header className="mx-auto max-w-5xl px-4 pt-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-primary">Your {tripTypeLabel(input.tripType)}</p>
            <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">{input.destination}</h1>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Moon className="size-4" />{t.nights} nights · {input.checkIn} → {input.checkOut}</span>
              <span className="inline-flex items-center gap-1"><Users className="size-4" />{input.people} people</span>
              {!!input.origins?.length && (
                <span className="inline-flex items-center gap-1">
                  <Plane className="size-4" />
                  {input.origins.map((o) => `${o.city}: ${o.travelers}`).join(" · ")}
                  {" "}({input.departDate || input.checkIn} → {input.returnDate || input.checkOut})
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            {onReset && <Button variant="outline" className="rounded-full" onClick={onReset}>Edit trip</Button>}
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/assistant">
                <img src={assistantMark} alt="" width={816} height={816} loading="lazy" className="size-4" />
                Ask Tripful
              </Link>
            </Button>
            <Button variant="ink" onClick={share} disabled={saving}>
              <Share2 className="size-4" />{saving ? "Saving…" : "Save / Share"}
            </Button>
          </div>
        </div>
        <p className="mt-4 rounded-xl bg-secondary px-4 py-2 text-sm text-secondary-foreground">
          All prices are AI-generated <strong>estimates</strong> — check live rates before booking.
        </p>
      </header>

      {!!input.origins?.length && (
        <Section title="Flights" icon={<Plane className="size-5" />}>
          {input.origins.map((o, i) => (
            <div key={`${o.city}-${i}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4 shadow-card">
              <div>
                <p className="font-semibold">{o.city} → {input.destination}</p>
                <p className="text-sm text-muted-foreground">
                  {o.travelers} traveler{o.travelers === 1 ? "" : "s"} · {input.departDate || input.checkIn} → {input.returnDate || input.checkOut}
                </p>
              </div>
              <Button asChild variant="outline" className="rounded-full">
                <a href={flightLink(o, input)} target="_blank" rel="noreferrer">
                  Search flights<ExternalLink className="size-4" />
                </a>
              </Button>
            </div>
          ))}
        </Section>
      )}

      <Section title="Whole-house rentals" icon={<BedDouble className="size-5" />}>
        {airbnbs.map((s) => (
          <StayCard key={s.id} stay={s} state={state} nights={t.nights} onSelect={() => setState((st) => ({ ...st, selectedStayId: st.selectedStayId === s.id ? null : s.id }))} />
        ))}
      </Section>
      <Section title="Hotels" icon={<Building2 className="size-5" />}>
        {hotels.map((s) => (
          <StayCard key={s.id} stay={s} state={state} nights={t.nights} onSelect={() => setState((st) => ({ ...st, selectedStayId: st.selectedStayId === s.id ? null : s.id }))} />
        ))}
      </Section>

      <section className="mx-auto mt-10 max-w-5xl px-4">
        <h2 className="text-2xl font-extrabold">Activities</h2>
        <p className="text-sm text-muted-foreground">Tap to add to the plan.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {suggestions.activities.map((a) => {
            const on = state.selectedActivityIds.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleActivity(a.id)}
                className={cn(
                  "flex gap-3 rounded-2xl border-2 bg-card p-4 text-left shadow-card transition",
                  on ? "border-accent" : "border-transparent hover:border-border",
                )}
              >
                <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-accent bg-accent text-accent-foreground" : "border-border")}>
                  {on && <Check className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{a.name}</span>
                    <span className="shrink-0 text-sm font-semibold">~{usd(a.costPerPerson)}<span className="font-normal text-muted-foreground">/pp</span></span>
                  </span>
                  <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{a.category}</span>
                  <span className="mt-2 block text-sm text-muted-foreground">{a.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mx-auto mt-10 max-w-5xl px-4">
        <h2 className="text-2xl font-extrabold">Other estimates</h2>
        <div className="mt-4 grid gap-3 rounded-2xl bg-card p-4 shadow-card sm:grid-cols-3">
          <MoneyField label="Food / person / day" value={state.extras.foodPerPersonPerDay} onChange={(v) => setExtra("foodPerPersonPerDay", v)} />
          <MoneyField label="Drinks / person / day" value={state.extras.drinksPerPersonPerDay} onChange={(v) => setExtra("drinksPerPersonPerDay", v)} />
          <MoneyField label="Transport / person (total)" value={state.extras.transportPerPerson} onChange={(v) => setExtra("transportPerPerson", v)} />
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-card p-4 shadow-card">
          <span className="flex items-center gap-2">
            <Crown className="size-5 text-primary" />
              <span>
                <span className="block font-semibold">
                  {input.tripType === "bachelor" ? "Guest of honor goes free" : input.tripType === "couples" ? "One couple goes free" : "One person goes free"}
                </span>
                <span className="text-sm text-muted-foreground">Split their share among the other {Math.max(0, t.people - 1)} guests</span>
              </span>
          </span>
          <Switch checked={state.groomFree} onCheckedChange={(v) => setState((s) => ({ ...s, groomFree: v }))} />
        </label>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 bg-ink text-ink-foreground shadow-pop">
        <div className="mx-auto max-w-5xl px-4 py-3">
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs opacity-75">
            <span>Stay {usd(t.lodging)}</span>
            <span>Activities {usd(t.activities)}</span>
            <span>Food {usd(t.food)}</span>
            <span>Drinks {usd(t.drinks)}</span>
            <span>Transport {usd(t.transport)}</span>
          </div>
          <div className="mt-1 flex items-end justify-between gap-4">
            <div>
              <div className="text-xs uppercase tracking-wider opacity-75">Est. total</div>
              <div className="font-display text-2xl font-extrabold">{usd(t.total)}</div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider opacity-75">
                Per person{state.groomFree && t.people > 1 ? ` (${t.payers} paying)` : ""}
              </div>
              <div className="font-display text-3xl font-extrabold text-sunset">{usd(t.perPerson)}</div>
            </div>
          </div>
          {!state.selectedStayId && <p className="mt-1 text-xs opacity-75">Pick a stay to include lodging.</p>}
        </div>
      </div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mx-auto mt-10 max-w-5xl px-4">
      <h2 className="flex items-center gap-2 text-2xl font-extrabold">{icon}{title}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function StayCard({ stay, state, nights, onSelect }: { stay: Stay; state: TripState; nights: number; onSelect: () => void }) {
  const on = state.selectedStayId === stay.id;
  return (
    <div className={cn("flex flex-col rounded-2xl border-2 bg-card p-4 shadow-card transition", on ? "border-primary" : "border-transparent")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold leading-tight">{stay.name}</h3>
          <p className="text-sm text-muted-foreground">{stay.neighborhood}{stay.type === "airbnb" ? ` · sleeps ${stay.sleeps}` : ""}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-bold">~{usd(stay.nightlyPrice)}</div>
          <div className="text-xs text-muted-foreground">/night est.</div>
        </div>
      </div>
      <p className="mt-2 flex-1 text-sm">{stay.whyItFits}</p>
      <p className="mt-2 text-xs text-muted-foreground">≈ {usd(stay.nightlyPrice * nights)} for {nights} nights</p>
      <div className="mt-3 flex gap-2">
        <Button onClick={onSelect} variant={on ? "default" : "outline"} className="flex-1 rounded-full">
          {on ? <><Check className="size-4" />Selected</> : "Select"}
        </Button>
        <Button asChild variant="ghost" className="rounded-full">
          <a href={stayLink(stay, state.input)} target="_blank" rel="noreferrer">
            {stay.type === "airbnb" ? "Airbnb" : "Booking"}<ExternalLink className="size-4" />
          </a>
        </Button>
      </div>
    </div>
  );
}

function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <div className="relative mt-1">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
        <Input type="number" min={0} inputMode="numeric" className="pl-7" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </label>
  );
}
