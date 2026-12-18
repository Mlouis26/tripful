import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CalendarDays, Check, Clock, ExternalLink, Globe, Loader2, Lock, MapPin, RefreshCw, Share2, Sparkles, Star, Ticket, Users, Moon, Crown, Plane, Vote, Wand2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { BLOCKED_MESSAGE, DraggableActivity, ItineraryBoard, ItineraryDnd, SlotPicker } from "@/components/Itinerary";
import { SetPlanDialog, planSummary } from "@/components/SetPlans";
import { toast } from "sonner";
import assistantMark from "@/assets/assistant-mark.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { saveTripSnapshot } from "@/lib/trip-store";
import {
  activityLinks, calcTotals, flightLink, placeActivity, plannedActivityIds, setPlanSlots, slots, splitSetPlans, tripDays, usd, tripTypeLabel,
  type Activity, type Itinerary, type SetPlan, type TripState,
} from "@/lib/trip";
import { moreActivities, saveTrip, specialRequest } from "@/lib/trip.functions";
import { InviteGroup } from "@/components/InviteGroup";
import { StaysSection } from "@/components/Stays";
import { PlanningProgress } from "@/components/PlanningProgress";
import { QuickGuide, useFirstVisitGuide } from "@/components/QuickGuide";
import type { ChecklistItem } from "@/lib/onboarding";
import { useTapOnly } from "@/hooks/use-tap-only";
import type { PollKind } from "@/lib/group";

/** Present on a group trip: lets the organizer turn options into poll items. */
export type VoteHooks = { canAdd: boolean; has: (kind: PollKind, refId: string) => boolean; add: (kind: PollKind, refId: string, label: string) => void };

function VoteButton({ vote, kind, refId, label }: { vote?: VoteHooks | undefined; kind: PollKind; refId: string; label: string }) {
  if (!vote) return null;
  const on = vote.has(kind, refId);
  if (!vote.canAdd && !on) return null;
  return (
    <Button size="sm" variant={on ? "secondary" : "ghost"} className="rounded-full" disabled={on || !vote.canAdd} onClick={() => vote.add(kind, refId, label)}>
      <Vote className="size-4" />{on ? "In the vote" : "Add to vote"}
    </Button>
  );
}

/** Present on a group trip: guest-submitted activities. */
export type GroupHooks = { addButton: React.ReactNode; settings?: React.ReactNode; actions: (a: Activity) => React.ReactNode };

export function TripPlanner({ initial, onReset, vote, readOnly, onChange, group, groupActivities, invited, onInvited }: {
  initial: TripState; onReset?: () => void; vote?: VoteHooks; group?: GroupHooks; groupActivities?: Activity[];
  /** A group is known to have been created from this trip (always true on the group page). */
  invited?: boolean | undefined; onInvited?: (() => void) | undefined;
  /** Guests in a group see the plan but can't change it. */
  readOnly?: boolean;
  onChange?: (s: TripState) => void;
}) {
  const [state, setRaw] = useState<TripState>(initial);
  const setState: typeof setRaw = (v) => {
    if (readOnly) {
      toast.message("Only the organizer can change the plan.");
      return;
    }
    setRaw(v);
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    onChange?.(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  // Guest submissions change from the server; fold them in without losing local edits.
  const groupSig = JSON.stringify(groupActivities ?? null);
  useEffect(() => {
    if (!groupActivities) return;
    setRaw((s) => ({ ...s, suggestions: { ...s.suggestions, activities: [...s.suggestions.activities.filter((a) => a.source !== "group"), ...groupActivities] } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupSig]);
  const [saving, setSaving] = useState(false);
  // Phones and touch screens get the tap path only; drag and drop stays a desktop shortcut.
  const tapOnly = useTapOnly();
  const special = useServerFn(specialRequest);
  const [request, setRequest] = useState("");
  const save = useServerFn(saveTrip);
  const more = useServerFn(moreActivities);
  const [busy, setBusy] = useState<string | null>(null); // "regen" | activity id
  const t = useMemo(() => calcTotals(state), [state]);
  const { input, suggestions } = state;
  const itinerary = state.itinerary ?? {};
  const planned = plannedActivityIds(state);

  const blocked = useMemo(() => setPlanSlots(input), [input]);
  const outsidePlans = splitSetPlans(input).outside;
  const days = tripDays(input);
  const [planTarget, setPlanTarget] = useState<SetPlan | "new" | null>(null);
  const savePlan = (p: SetPlan) => {
    setState((s) => {
      const list = s.input.setPlans ?? [];
      return { ...s, input: { ...s.input, setPlans: list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p] } };
    });
    setPlanTarget(null);
  };
  const removePlan = (id: string) => {
    setState((s) => ({ ...s, input: { ...s.input, setPlans: (s.input.setPlans ?? []).filter((x) => x.id !== id) } }));
    setPlanTarget(null);
  };

  const setItinerary = (next: Itinerary) => {
    // Last line of defence: nothing new goes into a slot a set plan covers, whatever path asked for it.
    if (Object.keys(next).some((k) => blocked[k] && (next[k] ?? []).some((id) => !(itinerary[k] ?? []).includes(id)))) {
      toast.message(BLOCKED_MESSAGE);
      return;
    }
    setState((s) => {
      const placed = new Set(Object.values(next).flat());
      const removed = Object.values(s.itinerary ?? {}).flat().filter((id) => !placed.has(id));
      return { ...s, itinerary: next, selectedActivityIds: s.selectedActivityIds.filter((id) => !removed.includes(id)) };
    });
  };
  const placeOf = (id: string) => {
    const key = Object.keys(itinerary).find((k) => itinerary[k]?.includes(id));
    if (!key) return null;
    const [d, slot] = key.split(":");
    return `Day ${Number(d) + 1}, ${slots.find((x) => x.id === slot)?.label ?? ""}`;
  };

  async function fetchMore(opts: { like?: Activity; count: number }) {
    const res = await more({
      data: {
        input,
        exclude: suggestions.activities.map((a) => a.name),
        count: opts.count,
        ...(opts.like ? { like: { name: opts.like.name, category: opts.like.category, ...(opts.like.interest ? { interest: opts.like.interest } : {}) } } : {}),
      },
    });
    if (!res.ok) throw new Error(res.error);
    return res.activities;
  }
  async function regenerate() {
    setBusy("regen");
    try {
      const keep = suggestions.activities.filter((a) => planned.includes(a.id));
      const fresh = await fetchMore({ count: Math.max(4, 10 - keep.length) });
      setState((s) => ({ ...s, suggestions: { ...s.suggestions, activities: [...keep, ...fresh] } }));
      toast.success("Fresh activity ideas", { description: "Anything on your itinerary was kept." });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't regenerate.");
    } finally {
      setBusy(null);
    }
  }
  async function askSpecial() {
    if (request.trim().length < 3) return;
    setBusy("special");
    try {
      const res = await special({ data: { input, request: request.trim(), exclude: suggestions.activities.map((a) => a.name) } });
      if (!res.ok) throw new Error(res.error);
      setState((s) => ({ ...s, suggestions: { ...s.suggestions, activities: [...s.suggestions.activities.filter((a) => a.interest !== "Special requests" || plannedActivityIds(s).includes(a.id)), ...res.activities] } }));
      toast.success(`${res.activities.length} ideas for your request`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't find matches.");
    } finally {
      setBusy(null);
    }
  }
  async function moreLike(a: Activity) {
    setBusy(a.id);
    try {
      const fresh = await fetchMore({ like: a, count: 3 });
      setState((s) => {
        const list = [...s.suggestions.activities];
        list.splice(list.findIndex((x) => x.id === a.id) + 1, 0, ...fresh);
        return { ...s, suggestions: { ...s.suggestions, activities: list } };
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't find more.");
    } finally {
      setBusy(null);
    }
  }

  // Keep the trip readable by the assistant (and by a reload) for this browser tab.
  useEffect(() => saveTripSnapshot(state), [state]);

  const setExtra = (k: keyof TripState["extras"], v: string) =>
    setState((s) => ({ ...s, extras: { ...s.extras, [k]: Math.max(0, Number(v) || 0) } }));

  async function share(kind: "trip" | "itinerary" = "trip") {
    setSaving(true);
    try {
      const { id } = await save({ data: state });
      const url = `${window.location.origin}/trip/${id}${kind === "itinerary" ? "?view=itinerary" : ""}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success(kind === "itinerary" ? "Read-only itinerary link copied!" : "Share link copied!", { description: url });
      } catch {
        toast.success("Trip saved", { description: url });
      }
      // Sharing creates a separate read-only snapshot, not the editable draft's URL.
    } catch {
      toast.error("Couldn't save the trip. Try again.");
    } finally {
      setSaving(false);
    }
  }

  // Shown once on a first visit to your own trip; never to guests or on the group page.
  const [guideOpen, setGuideOpen] = useFirstVisitGuide(!readOnly && !vote);
  const goTo = (item: ChecklistItem) => {
    const el = document.getElementById(item.target);
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    el.focus({ preventScroll: true });
  };

  const aiActs = suggestions.activities.filter((a) => a.source !== "group");
  const groupActs = suggestions.activities.filter((a) => a.source === "group");
  const renderCard = (a: Activity) => (
    <DraggableActivity key={a.id} id={a.id} enabled={!tapOnly}>
      <ActivityCard
        a={a}
        tap={tapOnly}
        state={state}
        place={placeOf(a.id)}
        ticked={!placeOf(a.id) && state.selectedActivityIds.includes(a.id)}
        loadingMore={busy === a.id}
        disabled={!!busy}
        onPlace={(key) => setItinerary(placeActivity(itinerary, a.id, key))}
        onUntick={() => setState((s) => ({ ...s, selectedActivityIds: s.selectedActivityIds.filter((x) => x !== a.id) }))}
        onMore={a.source === "group" ? undefined : () => moreLike(a)}
        extra={<><VoteButton vote={vote} kind="activity" refId={a.id} label={a.name} />{a.source === "group" && group?.actions(a)}</>}
      />
    </DraggableActivity>
  );
  return (
    <div className="pb-48">
      <header id="trip-details" tabIndex={-1} className="mx-auto max-w-5xl scroll-mt-4 px-4 pt-8 outline-hidden">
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
          <div className="flex flex-wrap gap-2">
            {onReset && <Button variant="outline" className="rounded-full" onClick={onReset}>Edit trip</Button>}
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/assistant">
                <img src={assistantMark} alt="" width={816} height={816} loading="lazy" className="size-4" />
                Ask Tripful
              </Link>
            </Button>
            {!vote && <InviteGroup state={state} onCreated={onInvited} />}
            <Button variant="ink" onClick={() => share()} disabled={saving}>
              <Share2 className="size-4" />{saving ? "Saving…" : "Save / Share"}
            </Button>
          </div>
        </div>
        <p className="mt-4 rounded-xl bg-secondary px-4 py-2 text-sm text-secondary-foreground">
          All prices are <strong>estimates</strong> and may change on the booking site — check live rates before booking.
        </p>
      </header>

      {!readOnly && <PlanningProgress state={state} invited={!!invited || !!vote} onGo={goTo} onGuide={() => setGuideOpen(true)} />}

      {!!input.origins?.length && (
        <Section id="flights" title="Flights" icon={<Plane className="size-5" />}>
          {input.origins.map((o, i) => (
            <div key={`${o.city}-${i}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4 shadow-card">
              <div>
                <p className="font-semibold">{o.city} → {input.destination}</p>
                <p className="text-sm text-muted-foreground">
                  {o.travelers} traveler{o.travelers === 1 ? "" : "s"} · {input.departDate || input.checkIn} → {input.returnDate || input.checkOut}
                </p>
              </div>
              <div className="flex gap-2">
              {!readOnly && <Button variant={state.selectedFlights?.includes(`${i}:${o.city}`) ? "secondary" : "outline"} aria-pressed={state.selectedFlights?.includes(`${i}:${o.city}`) ?? false} onClick={() => setState((s) => { const id = `${i}:${o.city}`; const ids = s.selectedFlights ?? []; return { ...s, selectedFlights: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }; })}>{state.selectedFlights?.includes(`${i}:${o.city}`) ? <><Check className="size-4" />Selected</> : "Select flight option"}</Button>}
              <VoteButton vote={vote} kind="flight" refId={`${i}:${o.city}`} label={`Flight from ${o.city}`} />
              <Button asChild variant="outline" className="rounded-full">
                <a href={flightLink(o, input)} target="_blank" rel="noreferrer">
                  Search flights<ExternalLink className="size-4" />
                </a>
              </Button>
              </div>
            </div>
          ))}
        </Section>
      )}

      <StaysSection
        state={state}
        nights={t.nights}
        readOnly={readOnly}
        update={(fn) => setState(fn)}
        onAdded={vote?.canAdd ? (s) => vote.add("stay", s.id, s.name) : undefined}
        voteButton={vote ? (s) => <VoteButton vote={vote} kind="stay" refId={s.id} label={s.name} /> : undefined}
      />

      <ItineraryDnd enabled={!tapOnly} itinerary={itinerary} activities={suggestions.activities} blocked={blocked} onChange={setItinerary}>
        <section id="activities" tabIndex={-1} className="mx-auto mt-10 max-w-5xl scroll-mt-4 px-4 outline-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold">Activities</h2>
              <p className="text-sm text-muted-foreground">{tapOnly ? "Tap “Add to itinerary” on any activity, then pick the day and time." : "Drag a card onto a day below, or tap “Add to itinerary”."}</p>
            </div>
            <Button variant="outline" className="rounded-full" onClick={regenerate} disabled={!!busy}>
              {busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Regenerate
            </Button>
          </div>
          {group && (
            <div className="mt-6 rounded-3xl border-2 border-dashed border-accent bg-accent/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-lg font-extrabold"><Users className="size-5" />Suggested by the group</h3>
                  <p className="text-sm text-muted-foreground">Anyone on the trip can add ideas. They're priced once they're on the itinerary or locked in.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">{group.settings}{group.addButton}</div>
              </div>
              {groupActs.length ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{groupActs.map(renderCard)}</div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No suggestions yet — be the first.</p>
              )}
            </div>
          )}

          {!readOnly && (
            <div className="mt-6 rounded-2xl bg-card p-4 shadow-card">
              <label htmlFor="special" className="flex items-center gap-2 font-semibold"><Wand2 className="size-4 text-primary" />Special requests</label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Textarea id="special" maxLength={500} rows={2} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. private chef for Saturday night, ideally Italian, budget $100 per person" />
                <Button variant="ink" className="shrink-0 self-end rounded-full" onClick={askSpecial} disabled={!!busy || request.trim().length < 3}>
                  {busy === "special" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Find matches
                </Button>
              </div>
            </div>
          )}

          {groupBy(aiActs).map(([g, list]) => (
            <div key={g} className="mt-6">
              <h3 className="text-sm font-bold uppercase tracking-widest text-primary">{g}</h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map(renderCard)}</div>
            </div>
          ))}
        </section>

        <section className="mx-auto mt-10 max-w-5xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-2xl font-extrabold"><CalendarDays className="size-5" />Itinerary</h2>
              <p className="text-sm text-muted-foreground">{tapOnly ? "Use Move to change the day or time." : "Drag to reorder or move between days."} Everything here counts toward the total.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!readOnly && (
                <Button variant="outline" className="rounded-full" onClick={() => setPlanTarget("new")}>
                  <Lock className="size-4" />Add a set plan
                </Button>
              )}
              <Button variant="outline" className="rounded-full" onClick={() => share("itinerary")} disabled={saving}>
                <Share2 className="size-4" />Share itinerary
              </Button>
            </div>
          </div>
          {outsidePlans.length > 0 && (
            <div role="alert" className="mt-4 rounded-2xl border-2 border-destructive/40 bg-destructive/10 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-semibold text-destructive"><AlertTriangle className="size-4" />{outsidePlans.length === 1 ? "A set plan is" : "Some set plans are"} outside the trip dates</p>
              <p className="mt-1 text-muted-foreground">Not shown on the itinerary or counted in the total until the day is fixed.</p>
              <ul className="mt-2 space-y-1.5">
                {outsidePlans.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words"><strong>{p.name}</strong> · {planSummary(p, days)}</span>
                    {!readOnly && <Button size="sm" variant="outline" className="h-9 rounded-full" onClick={() => setPlanTarget(p)}>Edit plan</Button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4"><ItineraryBoard state={state} onChange={setItinerary} tapOnly={tapOnly} onEditPlan={readOnly ? undefined : setPlanTarget} /></div>
        </section>
      </ItineraryDnd>
      {!readOnly && <QuickGuide open={guideOpen} onOpenChange={setGuideOpen} />}
      {!readOnly && <SetPlanDialog target={planTarget} days={days} onSave={savePlan} onRemove={removePlan} onClose={() => setPlanTarget(null)} />}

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
            {t.setPlans > 0 && <span>Set plans {usd(t.setPlans)}</span>}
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
          {!t.lodging && <p className="mt-1 text-xs opacity-75">Add a listing and choose it to include lodging.</p>}
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} tabIndex={-1} className="mx-auto mt-10 max-w-5xl scroll-mt-4 px-4 outline-hidden">
      <h2 className="flex items-center gap-2 text-2xl font-extrabold">{icon}{title}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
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

function groupBy(list: Activity[]): [string, Activity[]][] {
  const m = new Map<string, Activity[]>();
  for (const a of list) {
    const k = a.interest || a.category || "Other";
    m.set(k, [...(m.get(k) ?? []), a]);
  }
  return [...m.entries()];
}

const linkIcon = { map: MapPin, web: Globe, reviews: Star } as const;

function ActivityCard({
  a, state, tap = false, place, ticked, loadingMore, disabled, onPlace, onUntick, onMore, extra,
}: {
  a: Activity; state: TripState; tap?: boolean; place: string | null; ticked: boolean; loadingMore: boolean; disabled: boolean;
  onPlace: (key: string) => void; onUntick: () => void; onMore?: (() => void) | undefined; extra?: React.ReactNode;
}) {
  const links = activityLinks(a, state.input);
  const mine = a.source === "group";
  return (
    <div className={cn("flex h-full flex-col rounded-2xl border-2 bg-card p-4 shadow-card transition", !tap && "cursor-grab active:cursor-grabbing", place || ticked ? "border-accent" : "border-transparent hover:border-border")}>
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold">{a.name}</span>
        <span className="shrink-0 text-right text-sm font-semibold">
          {a.costUnknown ? <span className="font-normal text-muted-foreground">Cost TBD</span> : <>~{usd(a.costPerPerson)}<span className="font-normal text-muted-foreground">/pp</span></>}
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Estimate</span>
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5 text-xs font-medium text-muted-foreground">
        <span className={cn("rounded-full px-2 py-0.5 font-semibold", mine ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground")}>
          {mine ? `Suggested by ${a.suggestedBy ?? "the group"}` : "AI suggested"}
        </span>
        <span className="rounded-full bg-muted px-2 py-0.5">{a.category}</span>
        {!!a.durationHours && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5"><Clock className="size-3" />~{Math.round(a.durationHours * 10) / 10}h</span>}
        {a.bookingRequired && <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-destructive"><Ticket className="size-3" />Booking required</span>}
      </div>
      {a.description && <p className="mt-2 flex-1 text-sm text-muted-foreground">{a.description}</p>}
      {a.whyThisPick && <p className="mt-2 text-sm text-muted-foreground"><span className="font-semibold text-primary">Why this pick: </span>{a.whyThisPick}</p>}
      {!a.description && <div className="flex-1" />}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm" onPointerDown={(e) => e.stopPropagation()}>
        {links.map((l) => {
          const Icon = linkIcon[l.icon];
          return (
            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
              <Icon className="size-3.5" />{l.label}
            </a>
          );
        })}
      </div>
      <div className={cn("mt-3 flex flex-wrap items-center gap-2", tap && "[&_button]:min-h-11")} onPointerDown={(e) => e.stopPropagation()}>
        {place ? (
          <SlotPicker state={state} onPick={onPlace} label={place} variant="default" tap={tap} />
        ) : (
          <SlotPicker state={state} onPick={onPlace} tap={tap} />
        )}
        {ticked && <Button size="sm" variant="ghost" className="rounded-full" onClick={onUntick}><Check className="size-4" />In budget · remove</Button>}
        {onMore && (
          <Button size="sm" variant="ghost" className="rounded-full" onClick={onMore} disabled={disabled}>
            {loadingMore ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}More like this
          </Button>
        )}
        {extra}
      </div>
    </div>
  );
}
