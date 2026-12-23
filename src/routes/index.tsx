import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Crown, Heart, Loader2, MapPin, Plane, Plus, Sparkles, Users, Vote, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TripDatesPicker } from "@/components/TripDatesPicker";
import { TripPlanner } from "@/components/TripPlanner";
import { SetPlansEditor } from "@/components/SetPlans";
import { generateTrip } from "@/lib/trip.functions";
import { defaultExtras, flightFormDates, groupVibeOptions, interestOptions, lodgingOptions, paceOptions, surpriseTripInput, tripDays, tripTypes, usd, type Activity, type GroupVibe, type Lodging, type Pace, type SetPlan, type TripInput, type TripState, type TripType } from "@/lib/trip";
import { clearTripSnapshot, loadTripSnapshot } from "@/lib/trip-store";
import { cn } from "@/lib/utils";
import { SignInPrompt, useTripAuth } from "@/components/TripAuth";
import { SaveIndicator } from "@/components/SaveIndicator";
import { useTripAutosave } from "@/hooks/use-trip-autosave";
import { activeTripId, guestToken, setActiveTripId, type DraftSnapshot, type PlanningForm } from "@/lib/persistence";
import { getGuestDraft, getOwnedDraft } from "@/lib/persistence.functions";
import { markInvited, wasInvited } from "@/lib/onboarding";
import { flightStatusLabel, flightsOutsideTrip, type SavedFlight } from "@/lib/flights";
import { QuickGuide } from "@/components/QuickGuide";
import { GuestListPanel, savedPass, type GuestListInfo } from "@/components/GuestListPanel";
import { ensureTripGroup, findTripGroup } from "@/lib/guests.functions";
import { saveCreds } from "@/lib/group-store";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { resume?: string; new?: boolean } => ({ ...(typeof s["resume"] === "string" && /^[0-9a-f-]{36}$/i.test(s["resume"]) ? { resume: s["resume"] } : {}), ...(s["new"] === true || s["new"] === "true" ? { new: true } : {}) }),
  head: () => ({
    meta: [
      { title: "Tripful — plan the group trip in minutes" },
      { name: "description", content: "Bachelor or bachelorette party, couples escape or friends' getaway — stay searches, AI-picked activities and a live per-person cost split." },
      { property: "og:title", content: "Tripful" },
      { property: "og:description", content: "Stay searches, AI-picked activities and a live per-person cost split for any group trip." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const search = Route.useSearch();
  return <Index key={`${search.resume ?? "home"}:${search.new ?? false}`} />;
}

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function Index() {
  const search = Route.useSearch();
  const auth = useTripAuth();
  const getGuest = useServerFn(getGuestDraft);
  const getOwned = useServerFn(getOwnedDraft);
  const [restored, setRestored] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const booted = useRef(false);
  const gen = useServerFn(generateTrip);
  const ensureGroup = useServerFn(ensureTripGroup);
  const findGroup = useServerFn(findTripGroup);
  // The guest list lives on the server (it can hold phone numbers), so only its counts are kept here.
  const [guestInfo, setGuestInfo] = useState<GuestListInfo>({ groupId: null, headcount: 1, covered: 0 });
  const [skipInvite, setSkipInvite] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trip, setTrip] = useState<TripState | null>(null);
  const keptActivities = useRef<Activity[]>([]);
  const [form, setForm] = useState<PlanningForm>(() => {
    const a = new Date(Date.now() + 30 * 86400000);
    const b = new Date(a.getTime() + 3 * 86400000);
    return { destination: "Austin, TX", checkIn: iso(a), checkOut: iso(b), people: "8", vibe: "", budget: 1000, tripType: "group", lodging: "both", pace: "Balanced", groupVibe: "Chill" };
  });
  const [step, setStep] = useState<1 | 2>(1);
  const [flexible, setFlexible] = useState(true);
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState("");
  const toggleInterest = (i: string) => setInterests((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]));
  const addCustom = () => {
    const v = customInterest.trim().slice(0, 40);
    if (v && interests.length < 20 && !interests.some((x) => x.toLowerCase() === v.toLowerCase())) setInterests((xs) => [...xs, v]);
    setCustomInterest("");
  };
  const [origins, setOrigins] = useState([{ city: "", travelers: "" }]);
  // null = follow trip check-in / check-out
  const [departDate, setDepartDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);
  const [setPlans, setSetPlans] = useState<SetPlan[]>([]);
  const [flights, setFlights] = useState<SavedFlight[]>([]);
  const [planOpen, setPlanOpen] = useState(false);
  const days = tripDays(form);
  const outsidePlans = setPlans.filter((p) => !days.includes(p.day));
  useEffect(() => {
    if (!auth.ready || booted.current) return;
    booted.current = true;
    async function restore() {
      if (search.new) { setActiveTripId(null); clearTripSnapshot(); }
      const id = search.new ? null : search.resume ?? activeTripId();
      try {
        if (id) {
          const saved = auth.user ? await getOwned({ data: { id } }) : await getGuest({ data: { id, token: guestToken() } });
          if (!saved) { setRestoreError("This trip isn't available to this account or browser. Sign in to its account, or start a new trip."); return; }
          setDraftId(id); setActiveTripId(id);
          setForm(saved.form); setStep(saved.step); setFlexible(saved.flexible); setInterests(saved.interests); setCustomInterest(saved.customInterest);
          setOrigins(saved.origins); setDepartDate(saved.departDate); setReturnDate(saved.returnDate); setTrip(saved.trip); setSetPlans(saved.setPlans ?? saved.trip?.input.setPlans ?? []); setFlights(saved.flights ?? saved.trip?.input.flights ?? []);
        } else if (!search.new) {
          const legacy = loadTripSnapshot();
          if (legacy) { setTrip(legacy); setFlights(legacy.input.flights ?? []); }
        }
        setRestored(true);
      } catch { setRestoreError("Couldn't load your saved trip. Refresh to try again; your saved trip hasn't changed."); }
    }
    void restore();
    // The validated identity, not the User object's reference, controls restoration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.ready, auth.user?.id, search.new, search.resume]);
  const snapshot: DraftSnapshot = { form, step, flexible, interests, customInterest, origins, departDate, returnDate, trip, setPlans, flights };
  const autosave = useTripAutosave(snapshot, restored, draftId);
  // Whether a group was already created from this saved trip in this browser.
  const [invited, setInvited] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const hasTrip = !!trip;
  useEffect(() => { setInvited(hasTrip && wasInvited(activeTripId())); }, [hasTrip, autosave.status]);
  const navigate = Route.useNavigate();
  const listed = guestInfo.headcount > 1;
  // With guests listed, the People field follows the headcount (organizer plus guests).
  useEffect(() => {
    if (listed) setForm((f) => (f.people === String(guestInfo.headcount) ? f : { ...f, people: String(guestInfo.headcount) }));
  }, [listed, guestInfo.headcount]);
  const saveTripId = async () => { await autosave.flush(); return activeTripId(); };
  // A plan built for a trip that already has a group goes to that group's page, once it is saved here too.
  useEffect(() => {
    if (!trip || !openGroup) return;
    const id = openGroup;
    setOpenGroup(null);
    void autosave.flush().catch(() => {}).finally(() => { void navigate({ to: "/group/$id", params: { id } }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, openGroup]);
  useEffect(() => {
    // The new-trip command is consumed once; refresh then resumes the saved draft.
    if (search.new && autosave.status === "saved") void navigate({ to: "/", search: {}, replace: true });
  }, [search.new, autosave.status, navigate]);
  const { enabled: hasFlights, depart, ret, error: flightDateError } = flightFormDates(origins, form, departDate, returnDate);
  const setOrigin = (i: number, k: "city" | "travelers", v: string) =>
    setOrigins((os) => os.map((o, j) => (j === i ? { ...o, [k]: v } : o)));
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const outsideFlights = flightsOutsideTrip({ checkIn: form.checkIn, checkOut: form.checkOut, departDate: depart, returnDate: ret, flights });

  async function buildTrip(skip = false) {
    setError(null);
    if (!auth.user) return setError("Sign in to build your trip. Your answers are saved in this browser.");
    if (!form.checkIn || !form.checkOut) return setError("Choose your check-in and check-out dates.");
    if (form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    if (!skip && flightDateError) return setError(flightDateError);
    if (planOpen) return setError("Save or cancel the set plan you're editing first.");
    if (outsidePlans.length) return setError(`“${outsidePlans[0]?.name}” is outside your trip dates. Change its day or remove it under “Already have plans?”.`);
    const cleanOrigins = origins
      .filter((o) => o.city.trim())
      .map((o) => ({ city: o.city.trim(), travelers: Math.max(1, Math.floor(Number(o.travelers) || 1)) }));
    const personalized: TripInput = {
      destination: form.destination.trim() || "Austin, TX",
      checkIn: form.checkIn,
      checkOut: form.checkOut,
      people: Math.max(1, Math.floor(Number(form.people) || 1)),
      vibe: form.groupVibe,
      notes: form.vibe.trim(),
      pace: form.pace,
      groupVibe: form.groupVibe,
      budget: flexible ? null : form.budget,
      tripType: form.tripType,
      lodging: form.lodging,
      interests: customInterest.trim() && interests.length < 20 && !interests.some((i) => i.toLowerCase() === customInterest.trim().toLowerCase()) ? [...interests, customInterest.trim()] : interests,
      ...(cleanOrigins.length ? { origins: cleanOrigins, departDate: depart, returnDate: ret } : {}),
      ...(setPlans.length ? { setPlans } : {}),
      // Flights the user entered stay with the trip through every rebuild, including "Skip, surprise me".
      ...(flights.length ? { flights } : {}),
    };
    const input = skip ? surpriseTripInput(personalized) : personalized;
    setLoading(true);
    try {
      const res = await gen({ data: input });
      if (!res.ok) return setError(res.error);
      // Activities the user added themselves survive "Edit trip" and a rebuild.
      const own = keptActivities.current;
      const built: TripState = { input, suggestions: { ...res.suggestions, activities: [...res.suggestions.activities, ...own] }, selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false, ...(listed ? { covered: guestInfo.covered } : {}) };
      setTrip(built);
      const tripId = activeTripId();
      // The guest list may not have finished loading: ask the server whether this trip already has a group.
      const groupId = guestInfo.groupId ?? (tripId ? (await findGroup({ data: { tripId } }).catch(() => null))?.groupId ?? null : null);
      if (groupId && tripId) {
        // The plan goes into the group that was made for the invites: same group, same link.
        try {
          const pass = savedPass(groupId);
          const c = await ensureGroup({ data: { tripId, organizerName: "Organizer", trip: built as unknown as Record<string, unknown>, planReady: true, attach: true, ...(pass ? { creds: pass } : {}) } });
          saveCreds(c);
          markInvited(tripId);
          setOpenGroup(c.groupId);
        } catch {
          setError("Your plan is ready, but it couldn't be added to your group yet. Open “Invite group” on your trip and it will be added.");
        }
      }
      window.scrollTo({ top: 0 });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step === 2) { void buildTrip(); return; }
    setError(null);
    if (!form.checkIn || !form.checkOut) return setError("Choose your check-in and check-out dates.");
    if (form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    setStep(2);
    window.requestAnimationFrame(() => document.getElementById("planning-step")?.focus());
  }

  if (restoreError) return <main className="mx-auto max-w-xl px-4 py-12"><p role="alert">{restoreError}</p><div className="mt-4 flex gap-2"><Button asChild><Link to="/" search={{ new: true }}>Start a new trip</Link></Button><Button asChild variant="outline"><Link to="/auth">Sign in</Link></Button></div></main>;
  if (!restored) return <main className="mx-auto max-w-xl px-4 py-12"><p role="status">Loading your trip…</p></main>;
  if (trip) return <main className="min-h-screen"><div className="mx-auto max-w-5xl px-4 pt-3"><SaveIndicator status={autosave.status} retry={autosave.flush} /><SignInPrompt beforeSignIn={autosave.flush} /></div><TripPlanner initial={trip} saveTripId={saveTripId} invited={invited} onInvited={() => { markInvited(activeTripId()); setInvited(wasInvited(activeTripId())); }} onChange={(t) => { setTrip(t); setSetPlans(t.input.setPlans ?? []); setFlights(t.input.flights ?? []); }} onReset={() => { keptActivities.current = trip.suggestions.activities.filter((a) => a.source === "user"); clearTripSnapshot(); setTrip(null); }} /></main>;

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-xl px-4 py-6 sm:py-12">
        <SaveIndicator status={autosave.status} retry={autosave.flush} />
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
            { icon: CalendarDays, label: "Easy day-by-day itinerary" },
            { icon: Vote, label: "Group voting and cost split" },
          ].map(({ icon: Icon, label }) => (
            <li key={label} className="flex min-w-0 items-start gap-1.5 text-xs font-medium leading-4 text-muted-foreground">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
              <span>{label}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setGuideOpen(true)} className="mt-1 inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
          How it works
        </button>
        <QuickGuide open={guideOpen} onOpenChange={setGuideOpen} />

        <form onSubmit={submit} className="mt-2 space-y-5 border-t border-border pt-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary" aria-live="polite">Step {step} of 2</p>
            <div className="flex w-24 gap-1.5" role="progressbar" aria-label="Planning progress" aria-valuemin={0} aria-valuemax={2} aria-valuenow={step}>
              <span className="h-1.5 flex-1 rounded-full bg-primary" />
              <span className={cn("h-1.5 flex-1 rounded-full", step === 2 ? "bg-primary" : "bg-border")} />
            </div>
          </div>
          <div>
            <h2 id="planning-step" tabIndex={-1} className="text-2xl font-extrabold outline-none">{step === 1 ? "Where and when" : "Make it yours"}</h2>
            {step === 2 && <p className="mt-1 text-sm text-muted-foreground">Tell us what your group is into and we'll build the plan around it.</p>}
          </div>
          {step === 1 ? <>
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
                    "h-auto min-h-16 min-w-0 flex-col items-center gap-1 whitespace-normal rounded-lg border-2 px-2 py-2 text-xs font-semibold transition sm:p-3 sm:text-sm",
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
            <Input className="h-12" value={form.destination} onChange={set("destination")} required maxLength={120} />
          </Field>
          <TripDatesPicker checkIn={form.checkIn} checkOut={form.checkOut} onChange={(r) => setForm((f) => ({ ...f, ...r }))} />
          {outsidePlans.length > 0 && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {outsidePlans.length === 1 ? `Your set plan “${outsidePlans[0]?.name}” is` : `${outsidePlans.length} of your set plans are`} now outside these dates. Nothing was removed: change the dates back, or fix the day in the next step.
            </p>
          )}
          {outsideFlights.length > 0 && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {outsideFlights.length === 1 ? `Your saved flight from ${outsideFlights[0]?.flight.city} is` : `${outsideFlights.length} of your saved flights are`} now outside these dates. Nothing was removed: change the dates back, or edit the flight on your trip page.
            </p>
          )}
          <div>
            <Field label="People"><Input className="h-12" type="number" min={1} max={60} value={form.people} onChange={set("people")} required readOnly={listed} aria-describedby={listed ? "people-from-list" : undefined} /></Field>
            {listed && <p id="people-from-list" className="mt-1 text-xs text-muted-foreground">From your guest list: you plus {guestInfo.headcount - 1} {guestInfo.headcount === 2 ? "guest" : "guests"}.</p>}
          </div>
          <Button type="submit" variant="hero" size="lg" className="h-12 w-full text-base">
            Next <ArrowRight className="size-5" />
          </Button>
          </> : <div className="space-y-6">
              <Button type="button" variant="ghost" className="h-11 px-0 text-muted-foreground" disabled={loading} onClick={() => { setStep(1); setError(null); window.requestAnimationFrame(() => document.getElementById("planning-step")?.focus()); }}><ArrowLeft />Back to where and when</Button>
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold">Budget per person</legend>
                <div className="flex items-center justify-between gap-3">
                  <output className="text-2xl font-extrabold" aria-live="polite">{flexible ? "Flexible" : usd(form.budget)}</output>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-medium">Flexible<Switch checked={flexible} onCheckedChange={setFlexible} aria-label="Flexible budget" /></label>
                </div>
                <Slider aria-label="Budget per person" aria-valuetext={usd(form.budget)} className="min-h-11" min={100} max={10000} step={50} value={[form.budget]} onValueChange={(values) => { const value = values[0]; if (value !== undefined) { setFlexible(false); setForm((f) => ({ ...f, budget: value })); } }} />
                <div className="flex justify-between text-xs text-muted-foreground"><span>$100</span><span>$10,000 · total per person</span></div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Interests</legend>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Interests">
                  {[...interestOptions, ...interests.filter((i) => !interestOptions.includes(i))].map((i) => {
                    const on = interests.includes(i);
                    return <Button key={i} type="button" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => toggleInterest(i)} className="min-h-11 h-auto whitespace-normal rounded-full px-3 py-2">{on && <Check className="size-3.5" />}{i}</Button>;
                  })}
                </div>
                <div className="mt-3 flex gap-2">
                  <Input className="h-11" aria-label="Custom interest" placeholder="Add your own (e.g. wine tasting)" maxLength={40} value={customInterest} onChange={(e) => setCustomInterest(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
                  <Button className="h-11" type="button" variant="outline" onClick={addCustom} disabled={!customInterest.trim() || interests.length >= 20}><Plus />Add</Button>
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Pace</legend>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Pace">
                  {paceOptions.map((pace) => <Button key={pace} type="button" variant={form.pace === pace ? "secondary" : "outline"} role="radio" aria-checked={form.pace === pace} className={cn("h-12 rounded-lg", form.pace === pace && "border-2 border-primary")} onClick={() => setForm((f) => ({ ...f, pace }))}>{pace}</Button>)}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Group vibe</legend>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Group vibe">
                  {groupVibeOptions.map((groupVibe) => <Button key={groupVibe} type="button" variant={form.groupVibe === groupVibe ? "default" : "outline"} role="radio" aria-checked={form.groupVibe === groupVibe} className="h-11 rounded-full" onClick={() => setForm((f) => ({ ...f, groupVibe }))}>{groupVibe}</Button>)}
                </div>
              </fieldset>
              <Field label="Anything else we should know?">
                <Textarea rows={3} maxLength={500} placeholder="Optional: must-dos, dietary needs, things to avoid…" value={form.vibe} onChange={set("vibe")} />
              </Field>
              <SetPlansEditor plans={setPlans} days={days} onChange={setSetPlans} onEditingChange={setPlanOpen} />
              <div className="border-t border-border pt-5">
                <span className="mb-2 block text-sm font-semibold">Lodging type</span>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Lodging type">
                  {lodgingOptions.map((l) => <Button key={l.id} type="button" variant={form.lodging === l.id ? "secondary" : "outline"} role="radio" aria-checked={form.lodging === l.id} onClick={() => setForm((f) => ({ ...f, lodging: l.id }))} className={cn("h-auto min-h-12 whitespace-normal rounded-lg px-2 py-2", form.lodging === l.id && "border-2 border-primary")}>{l.label}</Button>)}
                </div>
              </div>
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
              <div className="space-y-3 border-t border-border pt-5">
                <p className="text-xs font-semibold uppercase tracking-widest text-primary">Your trip, your way</p>
                <p className="text-sm font-medium">{tripTypes.find((t) => t.id === form.tripType)?.label} · {form.destination} · {form.people} people · {form.checkIn} → {form.checkOut}</p>
                <p className="text-sm text-muted-foreground">{flexible ? "Flexible budget" : `${usd(form.budget)} / person`} · {form.pace} pace · {form.groupVibe} · {lodgingOptions.find((l) => l.id === form.lodging)?.label}</p>
                <p className="text-sm text-muted-foreground">{[...interests, ...(customInterest.trim() && !interests.includes(customInterest.trim()) ? [customInterest.trim()] : [])].join(" · ") || "A mix of local favorites"}</p>
                {form.vibe.trim() && <p className="break-words text-sm text-muted-foreground">{form.vibe.trim()}</p>}
                {setPlans.length > 0 && <p className="break-words text-sm text-muted-foreground">Set plans: {setPlans.map((p) => p.name).join(" · ")}</p>}
                {flights.length > 0 && <p className="break-words text-sm text-muted-foreground">Saved flights (kept): {flights.map((f) => `${f.city} · ${flightStatusLabel[f.status]}`).join(" · ")}</p>}
                {hasFlights && <p className="text-sm text-muted-foreground">Flying from {origins.filter((o) => o.city.trim()).map((o) => `${o.city} (${o.travelers || 1})`).join(" · ")}</p>}
                {auth.user && (skipInvite ? (
                  <Button type="button" variant="outline" className="h-12 w-full" onClick={() => setSkipInvite(false)}><Users className="size-4" />Invite your group</Button>
                ) : (
                  <GuestListPanel
                    destination={form.destination}
                    onChange={setGuestInfo}
                    onSkip={() => setSkipInvite(true)}
                    source={{
                      kind: "trip", planReady: false, currentTripId: activeTripId, saveTrip: saveTripId,
                      // Until the plan is built, the group holds the planning answers only.
                      trip: () => ({
                        input: { destination: form.destination.trim() || "Austin, TX", checkIn: form.checkIn, checkOut: form.checkOut, people: Math.max(1, Math.floor(Number(form.people) || 1)), vibe: form.groupVibe, tripType: form.tripType, lodging: form.lodging },
                        suggestions: { stays: [], activities: [] }, selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false,
                      }),
                    }}
                  />
                ))}
                <div className={auth.user ? "flex flex-wrap items-center gap-2" : "hidden"}>
                  <Button type="submit" variant="hero" size="lg" className="h-12 min-w-0 flex-1 px-5 text-base" disabled={loading}>
                    {loading ? <><Loader2 className="size-5 animate-spin" />Building your trip…</> : <>Build my trip <Sparkles className="size-5" /></>}
                  </Button>
                  <Button type="button" variant="link" className="h-12 px-2 text-sm" disabled={loading} onClick={() => void buildTrip(true)}>Skip, surprise me</Button>
                </div>
                {loading && <p role="status" className="text-center text-xs text-muted-foreground">Finding picks for your group… This usually takes 20–40 seconds.</p>}
              </div>
          </div>}
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        </form>
        {/* Outside the planning form: the sign-in box has a form of its own. */}
        {step === 2 && !auth.user && <div className="mt-5 overflow-hidden rounded-2xl border border-border">
          <SignInPrompt heading="Sign in to build your trip" beforeSignIn={autosave.flush} />
          <p className="bg-secondary/40 px-4 pb-4 text-sm text-muted-foreground">Trip ideas are made for signed-in people. Your answers are saved in this browser, so you can pick up right here after signing in.</p>
        </div>}
        <p className="mt-5 text-center text-sm text-muted-foreground">
          Not sure where to start?{" "}
          <Link to="/assistant" className="font-semibold text-primary underline-offset-4 hover:underline">
            Ask the Tripful assistant
          </Link>
        </p>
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
