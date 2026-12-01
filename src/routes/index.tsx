import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { CalendarDays, ChevronDown, Crown, Heart, Loader2, MapPin, Plane, Plus, Sparkles, Users, Vote, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TripPlanner } from "@/components/TripPlanner";
import { generateTrip } from "@/lib/trip.functions";
import { defaultExtras, flightFormDates, interestOptions, lodgingOptions, tripTypes, type Lodging, type TripInput, type TripState, type TripType } from "@/lib/trip";
import { clearTripSnapshot, loadTripSnapshot } from "@/lib/trip-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tripful — plan the group trip in minutes" },
      { name: "description", content: "Bachelor or bachelorette party, couples escape or friends' getaway — AI-picked stays, activities and a live per-person cost split." },
      { property: "og:title", content: "Tripful" },
      { property: "og:description", content: "AI-picked stays, activities and a live per-person cost split for any group trip." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function Index() {
  const gen = useServerFn(generateTrip);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trip, setTrip] = useState<TripState | null>(null);
  // A trip visited in this tab (e.g. after a detour to the assistant) picks up where it left off.
  useEffect(() => {
    const saved = loadTripSnapshot();
    if (saved) setTrip(saved);
  }, []);
  type FormState = { destination: string; checkIn: string; checkOut: string; people: string; vibe: string; budget: string; tripType: TripType; lodging: Lodging };
  const [form, setForm] = useState<FormState>(() => {
    const a = new Date(Date.now() + 30 * 86400000);
    const b = new Date(a.getTime() + 3 * 86400000);
    return { destination: "Austin, TX", checkIn: iso(a), checkOut: iso(b), people: "8", vibe: "", budget: "", tripType: "group", lodging: "both" };
  });
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState("");
  const toggleInterest = (i: string) => setInterests((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]));
  const addCustom = () => {
    const v = customInterest.trim().slice(0, 40);
    if (v && !interests.some((x) => x.toLowerCase() === v.toLowerCase())) setInterests((xs) => [...xs, v]);
    setCustomInterest("");
  };
  const [origins, setOrigins] = useState([{ city: "", travelers: "" }]);
  // null = follow trip check-in / check-out
  const [departDate, setDepartDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);
  const { enabled: hasFlights, depart, ret, error: flightDateError } = flightFormDates(origins, form, departDate, returnDate);
  const setOrigin = (i: number, k: "city" | "travelers", v: string) =>
    setOrigins((os) => os.map((o, j) => (j === i ? { ...o, [k]: v } : o)));
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    if (flightDateError) {
      setPersonalizeOpen(true);
      return setError(flightDateError);
    }
    const cleanOrigins = origins
      .filter((o) => o.city.trim())
      .map((o) => ({ city: o.city.trim(), travelers: Math.max(1, Math.floor(Number(o.travelers) || 1)) }));
    const input: TripInput = {
      destination: form.destination.trim() || "Austin, TX",
      checkIn: form.checkIn,
      checkOut: form.checkOut,
      people: Math.max(1, Math.floor(Number(form.people) || 1)),
      vibe: form.vibe.trim(),
      budget: form.budget ? Number(form.budget) : null,
      tripType: form.tripType,
      lodging: form.lodging,
      ...(interests.length ? { interests } : {}),
      ...(cleanOrigins.length ? { origins: cleanOrigins, departDate: depart, returnDate: ret } : {}),
    };
    setLoading(true);
    try {
      const res = await gen({ data: input });
      if (!res.ok) return setError(res.error);
      setTrip({ input, suggestions: res.suggestions, selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false });
      window.scrollTo({ top: 0 });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (trip) return <main className="min-h-screen"><TripPlanner initial={trip} onReset={() => { clearTripSnapshot(); setTrip(null); }} /></main>;

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-xl px-4 py-6 sm:py-12">
        <p className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs font-semibold uppercase tracking-widest text-secondary-foreground">
          <Sparkles className="size-3.5 text-primary" />AI trip planner
        </p>
        <h1 className="mt-3 text-4xl font-extrabold leading-[1.05] tracking-normal sm:mt-4 sm:text-6xl">
          Plan the trip. <span className="text-sunset">Split the cost.</span>
        </h1>
        <p className="mt-3 text-base text-muted-foreground sm:text-lg">Stays, flights, activities, a day-by-day itinerary, and group voting, all in one place.</p>
        <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4 sm:gap-3">
          {[
            { icon: Plane, label: "Stays & flights" },
            { icon: MapPin, label: "Activities you'll actually do" },
            { icon: CalendarDays, label: "Drag-and-drop itinerary" },
            { icon: Vote, label: "Group voting and cost split" },
          ].map(({ icon: Icon, label }) => (
            <li key={label} className="flex min-w-0 items-start gap-1.5 text-xs font-medium leading-4 text-muted-foreground">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <form onSubmit={submit} className="mt-4 space-y-4 rounded-3xl bg-card p-4 shadow-card sm:mt-5 sm:p-6">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Trip type">
            {tripTypes.map((t) => {
              const Icon = { bachelor: Crown, group: Users, couples: Heart }[t.id];
              const on = form.tripType === t.id;
              return (
                <Button
                  key={t.id}
                  type="button"
                  variant="ghost"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setForm((f) => ({ ...f, tripType: t.id }))}
                  className={cn(
                    "h-auto min-w-0 flex-col items-center gap-1 whitespace-normal rounded-2xl border-2 px-2 py-2 text-xs font-semibold transition sm:p-3 sm:text-sm",
                    on ? "border-primary bg-secondary/60" : "border-border bg-muted/40 hover:border-ring",
                  )}
                >
                  <Icon className={cn("size-5", on ? "text-primary" : "text-muted-foreground")} />
                  {t.label}
                </Button>
              );
            })}
          </div>
          <Field label="Destination">
            <Input value={form.destination} onChange={set("destination")} required maxLength={120} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check-in"><Input type="date" value={form.checkIn} onChange={set("checkIn")} required /></Field>
            <Field label="Check-out"><Input type="date" value={form.checkOut} onChange={set("checkOut")} required /></Field>
          </div>
          <Field label="People"><Input type="number" min={1} max={60} value={form.people} onChange={set("people")} required /></Field>
          {error && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" variant="hero" size="lg" className="h-12 w-full text-base" disabled={loading}>
            {loading ? <><Loader2 className="size-5 animate-spin" />Planning your trip…</> : <>Plan the trip <Sparkles className="size-5" /></>}
          </Button>
          {loading && <p className="text-center text-xs text-muted-foreground">This usually takes 20–40 seconds.</p>}

          <Collapsible
            open={personalizeOpen}
            onOpenChange={setPersonalizeOpen}
            className="border-t border-border pt-4"
          >
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span>
                <span className="block text-sm font-semibold">Personalize your trip</span>
                <span className="block text-xs text-muted-foreground">Optional: better results with more detail.</span>
              </span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", personalizeOpen && "rotate-180")} />
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-4 space-y-4 overflow-hidden">
              <Field label="Budget / person (optional)">
                <Input type="number" min={0} placeholder="$" value={form.budget} onChange={set("budget")} />
              </Field>
              <div className="space-y-2 rounded-2xl bg-muted/50 p-3">
                <span className="flex items-center gap-1.5 text-sm font-semibold"><Plane className="size-4" />Flying from</span>
                {origins.map((o, i) => (
                  <div key={i} className="flex gap-2">
                    <Input aria-label="Departure city or airport" placeholder="City or airport (e.g. ATL)" maxLength={80} value={o.city} onChange={(e) => setOrigin(i, "city", e.target.value)} />
                    <Input aria-label="Travelers" type="number" min={1} max={60} placeholder="# ppl" className="w-24 shrink-0" value={o.travelers} onChange={(e) => setOrigin(i, "travelers", e.target.value)} />
                    {origins.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" aria-label="Remove city" onClick={() => setOrigins((os) => os.filter((_, j) => j !== i))}><X className="size-4" /></Button>
                    )}
                  </div>
                ))}
                <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setOrigins((os) => [...os, { city: "", travelers: "" }])}>
                  <Plus className="size-4" />Add another city
                </Button>
                {hasFlights && (
                  <div className="space-y-2">
                    <p id="flight-date-defaults" className="text-xs text-muted-foreground">Defaults to your trip dates.</p>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Departure flight"><Input type="date" value={depart} required aria-describedby="flight-date-defaults" onChange={(e) => setDepartDate(e.target.value || null)} /></Field>
                      <Field label="Return flight"><Input type="date" value={ret} required aria-invalid={Boolean(flightDateError)} aria-describedby={flightDateError ? "flight-date-defaults flight-date-error" : "flight-date-defaults"} onChange={(e) => setReturnDate(e.target.value || null)} /></Field>
                    </div>
                    {flightDateError && <p id="flight-date-error" role="alert" className="text-sm text-destructive">{flightDateError}</p>}
                  </div>
                )}
              </div>
              <div>
                <span className="mb-1 block text-sm font-semibold">Lodging type</span>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Lodging type">
                  {lodgingOptions.map((l) => {
                    const on = form.lodging === l.id;
                    return (
                      <button key={l.id} type="button" role="radio" aria-checked={on} onClick={() => setForm((f) => ({ ...f, lodging: l.id }))}
                        className={cn("rounded-2xl border-2 px-2 py-2 text-sm font-semibold transition", on ? "border-primary bg-secondary/60" : "border-border bg-muted/40 hover:border-ring")}>
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <span className="mb-1 block text-sm font-semibold">Interests</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Interests">
                  {[...interestOptions, ...interests.filter((i) => !interestOptions.includes(i))].map((i) => {
                    const on = interests.includes(i);
                    return (
                      <button key={i} type="button" aria-pressed={on} onClick={() => toggleInterest(i)}
                        className={cn("rounded-full border px-3 py-1 text-sm font-medium transition", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted/40 hover:border-ring")}>
                        {i}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <Input aria-label="Custom interest" placeholder="Add your own (e.g. wine tasting)" maxLength={40} value={customInterest}
                    onChange={(e) => setCustomInterest(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
                  <Button type="button" variant="outline" onClick={addCustom} disabled={!customInterest.trim()}><Plus className="size-4" />Add</Button>
                </div>
              </div>
              <Field label="The vibe">
                <Textarea rows={3} maxLength={500} placeholder="chill, BBQ, live music, some nightlife" value={form.vibe} onChange={set("vibe")} />
              </Field>
              <Button type="submit" variant="hero" size="lg" className="h-12 w-full text-base" disabled={loading}>
                {loading ? <><Loader2 className="size-5 animate-spin" />Planning your trip…</> : <>Plan the trip <Sparkles className="size-5" /></>}
              </Button>
            </CollapsibleContent>
          </Collapsible>

          <p className="text-center text-sm text-muted-foreground">
            Not sure where to start?{" "}
            <Link to="/assistant" className="font-semibold text-primary underline-offset-4 hover:underline">
              Ask the Tripful assistant
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}
