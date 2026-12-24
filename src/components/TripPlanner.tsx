import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { useTripAuth } from "@/components/TripAuth";
import { AlertTriangle, CalendarDays, Check, Loader2, Lock, RefreshCw, Share2, Sparkles, Users, Moon, Crown, Plane, Vote, Wand2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { BLOCKED_MESSAGE, DraggableActivity, ItineraryBoard, ItineraryDnd } from "@/components/Itinerary";
import { ActivityCard, ActivityFormDialog, AddActivityCard } from "@/components/Activities";
import { PRICE_NOTE, activityToForm, money, userActivity } from "@/lib/activities";
import { SetPlanDialog, planSummary } from "@/components/SetPlans";
import { toast } from "sonner";
import assistantMark from "@/assets/assistant-mark.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { saveTripSnapshot } from "@/lib/trip-store";
import {
  calcTotals, pickedPerPerson, placeActivity, plannedActivityIds, removeFromItinerary, setPlanSlots, slots, splitSetPlans, tripDays, usd, tripTypeLabel,
  type Activity, type Itinerary, type SetPlan, type TripState,
} from "@/lib/trip";
import { moreActivities, saveTrip, specialRequest } from "@/lib/trip.functions";
import { InviteGroup } from "@/components/InviteGroup";
import { StaysSection } from "@/components/Stays";
import { FlightsSection } from "@/components/Flights";
import { PlanningProgress } from "@/components/PlanningProgress";
import { QuickGuide, useFirstVisitGuide } from "@/components/QuickGuide";
import type { ChecklistItem } from "@/lib/onboarding";
import { useTapOnly } from "@/hooks/use-tap-only";
import type { PollKind } from "@/lib/group";

/** Present on a group trip: lets the organizer turn options into poll items. */
export type VoteHooks = {
  canAdd: boolean; has: (kind: PollKind, refId: string) => boolean; add: (kind: PollKind, refId: string, label: string) => void;
  /** Thumbs-up on an activity card: a Yes vote, open to every member. */
  like: (refId: string) => { count: number; mine: boolean; closed: boolean };
  toggleLike: (refId: string, on: boolean) => Promise<void>;
};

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
export type GroupHooks = {
  onAdd: () => void; settings?: React.ReactNode; mine: (a: Activity) => boolean;
  onEdit: (a: Activity) => (() => void) | undefined; onRemove: (a: Activity) => (() => void) | undefined;
};

export function TripPlanner({ initial, onReset, vote, readOnly, resultsClosed, onChange, group, groupActivities, invited, onInvited, saveTripId }: {
  /** Saves the trip and returns its id; used to tie a new group to this trip. */
  saveTripId?: (() => Promise<string | null>) | undefined;
  initial: TripState; onReset?: () => void; vote?: VoteHooks; group?: GroupHooks; groupActivities?: Activity[];
  /** A group is known to have been created from this trip (always true on the group page). */
  invited?: boolean | undefined; onInvited?: (() => void) | undefined;
  /** Guests in a group see the plan but can't change it. */
  readOnly?: boolean;
  /** Finalized results keep the plan visible but lock every plan edit. */
  resultsClosed?: boolean | undefined;
  onChange?: (s: TripState) => void;
}) {
  const [state, setRaw] = useState<TripState>(initial);
  const setState: typeof setRaw = (v) => {
    if (readOnly || resultsClosed) {
      toast.message(resultsClosed ? "Results are locked. Reopen voting to change the plan." : "Only the organizer can change the plan.");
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
  // New AI ideas are for signed-in people only (the server enforces it); everything else stays open.
  const signedIn = !!useTripAuth().user;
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
      // Anything a person added is never replaced by fresh ideas.
      const keep = suggestions.activities.filter((a) => planned.includes(a.id) || a.source === "user" || a.source === "group");
      const fresh = await fetchMore({ count: Math.max(4, 10 - keep.length) });
      setState((s) => ({ ...s, suggestions: { ...s.suggestions, activities: [...keep, ...fresh] } }));
      toast.success("Fresh activity ideas", { description: "Your itinerary and anything your group added were kept." });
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

  // Activities the trip's owner added: saved with the trip like everything else here.
  const [actForm, setActForm] = useState<{ editing: Activity | null } | null>(null);
  const saveOwn = (a: Activity) =>
    setState((s) => {
      const list = s.suggestions.activities;
      return { ...s, suggestions: { ...s.suggestions, activities: list.some((x) => x.id === a.id) ? list.map((x) => (x.id === a.id ? a : x)) : [...list, a] } };
    });
  const removeOwn = (id: string) =>
    setState((s) => ({
      ...s, itinerary: removeFromItinerary(s.itinerary ?? {}, id), selectedActivityIds: s.selectedActivityIds.filter((x) => x !== id),
      suggestions: { ...s.suggestions, activities: s.suggestions.activities.filter((x) => x.id !== id) },
    }));

  const added = (a: Activity) => a.source === "user" || a.source === "group";
  const aiActs = suggestions.activities.filter((a) => !added(a));
  const addedActs = suggestions.activities.filter(added);
  const canAddOwn = !!group ? !resultsClosed : !readOnly;
  const renderCard = (a: Activity) => {
    const own = a.source === "user" && !readOnly;
    return (
      <DraggableActivity key={a.id} id={a.id} enabled={!tapOnly && !resultsClosed}>
        <ActivityCard
          a={a}
          grab={!tapOnly}
          state={state}
          viewer={{ guest: !!readOnly, mine: !!group?.mine(a) }}
          place={placeOf(a.id)}
          ticked={!placeOf(a.id) && state.selectedActivityIds.includes(a.id)}
          showLike={!!vote || !readOnly}
          like={vote ? { ...vote.like(a.id), toggle: (on) => vote.toggleLike(a.id, on) } : undefined}
          onPlace={(key) => setItinerary(placeActivity(itinerary, a.id, key))}
          onUntick={() => setState((s) => ({ ...s, selectedActivityIds: s.selectedActivityIds.filter((x) => x !== a.id) }))}
          more={added(a) || readOnly || !signedIn ? undefined : { run: () => moreLike(a), loading: busy === a.id, disabled: !!busy }}
          onEdit={own ? () => setActForm({ editing: a }) : a.source === "group" ? group?.onEdit(a) : undefined}
          onRemove={own ? () => removeOwn(a.id) : a.source === "group" ? group?.onRemove(a) : undefined}
        />
      </DraggableActivity>
    );
  };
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
            {!vote && <InviteGroup state={state} onCreated={onInvited} saveTrip={saveTripId} />}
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

      <FlightsSection
        state={state}
        readOnly={readOnly}
        update={(fn) => setState(fn)}
        optionActions={(id, city) => (
          <>
            {!readOnly && <Button variant={state.selectedFlights?.includes(id) ? "secondary" : "outline"} className="rounded-full" aria-pressed={state.selectedFlights?.includes(id) ?? false} onClick={() => setState((s) => { const ids = s.selectedFlights ?? []; return { ...s, selectedFlights: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }; })}>{state.selectedFlights?.includes(id) ? <><Check className="size-4" />Selected</> : "Select flight option"}</Button>}
            <VoteButton vote={vote} kind="flight" refId={id} label={`Flight from ${city}`} />
          </>
        )}
      />

      <StaysSection
        state={state}
        nights={t.nights}
        readOnly={readOnly}
        update={(fn) => setState(fn)}
        onAdded={vote?.canAdd ? (s) => vote.add("stay", s.id, s.name) : undefined}
        voteButton={vote ? (s) => <VoteButton vote={vote} kind="stay" refId={s.id} label={s.name} /> : undefined}
      />

      <ItineraryDnd enabled={!tapOnly && !resultsClosed} itinerary={itinerary} activities={suggestions.activities} blocked={blocked} onChange={setItinerary}>
        <section id="activities" tabIndex={-1} className="mx-auto mt-10 max-w-5xl scroll-mt-4 px-4 outline-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold">Activities</h2>
              <p className="text-sm text-muted-foreground">{tapOnly ? "Tap “Add to itinerary” on any activity, then pick the day and time." : "Drag a card onto a day below, or tap “Add to itinerary”."}</p>
            </div>
            {!readOnly && signedIn && (
              <Button variant="outline" className="min-h-11 rounded-full" onClick={regenerate} disabled={!!busy}>
                {busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Regenerate
              </Button>
            )}
          </div>
          <div className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground">
            <p className="text-lg font-extrabold" aria-live="polite">Picked so far: {money(pickedPerPerson(state))} / person</p>
            <p className="text-sm">
              {planned.length ? `From ${planned.length} ${planned.length === 1 ? "activity" : "activities"} on your itinerary.` : "Nothing on your itinerary yet."} Estimates only. {PRICE_NOTE}
            </p>
          </div>

          {!readOnly && !signedIn && (
            <p className="mt-6 rounded-2xl bg-card p-4 text-sm shadow-card">
              <Link to="/auth" className="font-semibold text-primary underline underline-offset-4">Sign in</Link> to get fresh activity ideas or ask for something specific. You can still add your own activities below.
            </p>
          )}
          {!readOnly && signedIn && (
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

          {(canAddOwn || addedActs.length > 0) && (
            <div className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-primary"><Users className="size-4" aria-hidden="true" />Added by your group</h3>
                {group?.settings}
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {addedActs.map(renderCard)}
                {canAddOwn && <AddActivityCard onClick={() => (group ? group.onAdd() : setActForm({ editing: null }))} />}
              </div>
            </div>
          )}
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
          <MoneyField label="Food / person / day" value={state.extras.foodPerPersonPerDay} onChange={(v) => setExtra("foodPerPersonPerDay", v)} disabled={resultsClosed} />
          <MoneyField label="Drinks / person / day" value={state.extras.drinksPerPersonPerDay} onChange={(v) => setExtra("drinksPerPersonPerDay", v)} disabled={resultsClosed} />
          <MoneyField label="Transport / person (total)" value={state.extras.transportPerPerson} onChange={(v) => setExtra("transportPerPerson", v)} disabled={resultsClosed} />
        </div>
        {state.covered != null ? (
          <p className="mt-3 flex items-center gap-2 rounded-2xl bg-card p-4 shadow-card">
            <Crown className="size-5 shrink-0 text-primary" />
            <span>
              <span className="block font-semibold">{state.covered > 0 ? `${state.covered} covered by the group` : "Nobody is covered by the group"}</span>
              <span className="text-sm text-muted-foreground">The cost is split between {t.payers} of {t.people}. Change who's covered in your guest list.</span>
            </span>
          </p>
        ) : (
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
            <Switch checked={state.groomFree} disabled={resultsClosed} onCheckedChange={(v) => setState((s) => ({ ...s, groomFree: v }))} />
          </label>
        )}
      </section>

      {actForm && (
        <ActivityFormDialog
          key={actForm.editing?.id ?? "new"}
          open
          onOpenChange={(o) => { if (!o) setActForm(null); }}
          shared={false}
          people={input.people}
          initial={actForm.editing ? activityToForm(actForm.editing) : null}
          onSubmit={(d) => {
            saveOwn(userActivity(d, actForm.editing?.id ?? `m:${crypto.randomUUID()}`));
            toast.success(actForm.editing ? "Saved" : "Activity added", { description: "It's saved with your trip." });
          }}
        />
      )}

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
                Per person{t.payers < t.people ? ` (${t.payers} paying)` : ""}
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

function MoneyField({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: string) => void; disabled?: boolean | undefined }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <div className="relative mt-1">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
        <Input type="number" min={0} inputMode="numeric" className="pl-7" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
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
