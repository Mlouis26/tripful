import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { BedDouble, Check, Clock, Copy, Crown, EyeOff, Lock, Plane, Sparkles, Trash2, Trophy, Unlock, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TripPlanner, type VoteHooks } from "@/components/TripPlanner";
import { cn } from "@/lib/utils";
import { addPoll, castVote, getGroup, likeActivity, joinGroup, updateGroupTrip, updatePoll } from "@/lib/group.functions";
import { BookingChecklist } from "@/components/BookingChecklist";
import { FinalPlan } from "@/components/FinalPlan";
import { applyBookings, bookingRows, bookingSummary } from "@/lib/bookings";
import { PaymentsPanel } from "@/components/PaymentsPanel";
import { useGroupActivityHooks } from "@/components/GroupActivities";
import { loadCreds, saveCreds, type GroupCreds } from "@/lib/group-store";
import { groupLink, INVITE_CLOSED, activityLike, applyLocks, toActivity, withGroupActivities, withoutGroupActivities, closesInLabel, isClosed, pendingVoters, rankPolls, reminderMessage, type Choice, type GroupView, type InviteView, type PollKind, type PollView } from "@/lib/group";
import { tripTypeLabel, type TripState } from "@/lib/trip";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GuestListPanel } from "@/components/GuestListPanel";
import { LockResultsReview } from "@/components/LockResultsReview";
import { useTripAuth } from "@/components/TripAuth";

export const Route = createFileRoute("/group/$id")({
  validateSearch: (s: Record<string, unknown>): { review?: boolean; k?: string } => ({
    ...(s["review"] === true || s["review"] === "true" ? { review: true } : {}),
    // The invite code that lets someone new join; members who already joined do not need it.
    ...(typeof s["k"] === "string" && s["k"] ? { k: s["k"].slice(0, 100) } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Vote on the trip — Tripful" },
      { name: "description", content: "Join the group with just your name and vote Yes, Maybe or No on stays, flights and activities." },
      { property: "og:title", content: "You're invited to vote on a trip — Tripful" },
      { property: "og:description", content: "Join with just your name and vote on stays, flights and activities." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GroupPage,
});

const kindIcon: Record<PollKind, React.ReactNode> = {
  stay: <BedDouble className="size-4" />,
  flight: <Plane className="size-4" />,
  activity: <Sparkles className="size-4" />,
};
const choices: { id: Choice; label: string }[] = [
  { id: "yes", label: "Yes" },
  { id: "maybe", label: "Maybe" },
  { id: "no", label: "No" },
];

function GroupPage() {
  const { id } = Route.useParams();
  const { review, k: inviteKey } = Route.useSearch();
  const [creds, setCreds] = useState<GroupCreds | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setCreds(loadCreds(id));
    setReady(true);
  }, [id]);
  const fetchGroup = useServerFn(getGroup);
  const qc = useQueryClient();
  const qk = ["group", id, creds?.memberId ?? null];
  const { data: loaded, isLoading } = useQuery({
    queryKey: qk,
    enabled: ready,
    refetchInterval: 4000, // live-ish counts without exposing votes to the browser directly
    queryFn: () => fetchGroup({ data: { groupId: id, ...(inviteKey ? { key: inviteKey } : {}), ...(creds ? { memberId: creds.memberId, token: creds.token } : {}) } }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["group", id] });

  if (!ready || isLoading) return <main className="grid min-h-screen place-items-center text-muted-foreground">Loading trip…</main>;
  if (!loaded) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center">
        <div>
          <h1 className="text-3xl font-extrabold">Trip not found</h1>
          <Link to="/" className="mt-4 inline-block font-semibold text-primary">Plan a new trip →</Link>
        </div>
      </main>
    );
  }
  // Until this browser has joined, the server sends only the invite: no plan, guest list, votes or money.
  const g = loaded.group;
  if (!g || !g.me || !creds) return <JoinForm group={loaded.invite} inviteKey={inviteKey} onJoined={(c) => { saveCreds(c); setCreds(c); }} />;
  if (!g.planReady) return <PlanPending g={g} creds={creds} refresh={refresh} />;
  return <GroupBoard g={g} creds={creds} refresh={refresh} reviewRequested={review === true} />;
}

function JoinForm({ group, inviteKey, onJoined }: { group: InviteView; inviteKey: string | undefined; onJoined: (c: GroupCreds) => void }) {
  const join = useServerFn(joinGroup);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const open = group.openNames;
  // With names waiting, the typed-name box appears only after "I'm not on the list".
  const [typing, setTyping] = useState(false);
  const organizer = group.organizer;
  const go = async (who: { name: string } | { guestId: string }) => {
    setBusy(true);
    try {
      onJoined(await join({ data: { groupId: group.id, ...(inviteKey ? { key: inviteKey } : {}), ...who } }));
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Couldn't join. Try again.");
    } finally {
      setBusy(false);
    }
  };
  if (group.closed) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center">
        <div className="max-w-md">
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">{tripTypeLabel(group.tripType)}</p>
          <h1 className="mt-1 text-3xl font-extrabold">{group.destination}</h1>
          <p className="mt-3 text-muted-foreground">{INVITE_CLOSED}</p>
          <p className="mt-2 text-sm text-muted-foreground">Already joined? Open the trip on the phone or browser you joined with.</p>
        </div>
      </main>
    );
  }
  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-md px-4 py-16">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">{tripTypeLabel(group.tripType)}</p>
        <h1 className="mt-1 text-4xl font-extrabold">{group.destination}</h1>
        <p className="mt-2 text-muted-foreground">
          {organizer ? `${organizer} invited you` : "You're invited"} {group.planReady ? "to vote on stays, flights and activities." : "to this trip. The plan is still being put together."} {group.joined} joined so far.
        </p>
        {open.length > 0 && (
          <div className="mt-6 space-y-2 rounded-3xl bg-card p-5 shadow-card">
            <p className="text-sm font-semibold">Which one is you?</p>
            <ul className="space-y-2">
              {open.map((o) => (
                <li key={o.id}>
                  <Button type="button" variant="outline" className="h-12 w-full justify-between text-base" disabled={busy} onClick={() => void go({ guestId: o.id })}>
                    <span className="truncate">{o.name}</span><span className="text-sm text-muted-foreground">That's me</span>
                  </Button>
                </li>
              ))}
            </ul>
            {!typing && <Button type="button" variant="link" className="h-11 w-full" onClick={() => setTyping(true)}>I'm not on the list</Button>}
          </div>
        )}
        {(open.length === 0 || typing) && (
          <form
            className="mt-6 space-y-3 rounded-3xl bg-card p-5 shadow-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void go({ name: name.trim() });
            }}
          >
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Your name</span>
              <Input autoFocus className="h-12" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jordan" />
            </label>
            <Button type="submit" variant="hero" className="h-12 w-full" disabled={busy || !name.trim()}>
              <UserPlus className="size-4" />{busy ? "Joining…" : "Join the trip"}
            </Button>
          </form>
        )}
        <p className="mt-3 text-center text-xs text-muted-foreground">No account needed.</p>
      </div>
    </main>
  );
}

/** The organizer's guest list, from the group page. Phone numbers load only for the signed-in owner. */
function GuestListButton({ g, creds, refresh }: { g: GroupView; creds: GroupCreds; refresh: () => void }) {
  const auth = useTripAuth();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) refresh(); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="rounded-full"><UserPlus className="size-4" />Guest list</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Your guest list</DialogTitle>
          <DialogDescription>Add, rename or remove guests, and choose who is covered by the group.</DialogDescription>
        </DialogHeader>
        {auth.user ? (
          <GuestListPanel destination={g.trip.input.destination} source={{ kind: "group", groupId: g.id, creds, hasOwner: g.hasOwner }} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Sign in to manage your guest list. Guest details stay private to your account.</p>
            <Button asChild variant="hero" className="h-12 w-full"><Link to="/auth">Sign in</Link></Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Invites went out before the plan was built: guests can join and see who's coming while the organizer finishes. */
function PlanPending({ g, creds, refresh }: { g: GroupView; creds: GroupCreds; refresh: () => void }) {
  const me = g.me;
  const isOrg = !!me?.isOrganizer;
  // Everyone invited, as plain names: no numbers and no word on who has joined.
  const names = [...g.members.map((m) => m.name), ...g.openNames.map((o) => o.name)];
  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-md px-4 py-16">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">{tripTypeLabel(g.trip.input.tripType)}</p>
        <h1 className="mt-1 text-4xl font-extrabold">{g.trip.input.destination}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{g.trip.input.checkIn} → {g.trip.input.checkOut}</p>
        <p className="mt-4 rounded-2xl bg-secondary/60 p-4 text-sm">
          {isOrg ? "Your guests can join now. Finish building the plan and it will show up here, on this same link." : `You're in${me ? ` as ${me.name}` : ""}. Your organizer is still building the plan. Check back on this link soon to vote and see the costs.`}
        </p>
        <h2 className="mt-6 text-sm font-semibold">Who's coming ({names.length})</h2>
        <ul className="mt-2 divide-y rounded-2xl bg-card shadow-card">
          {names.map((n, i) => <li key={`${n}:${i}`} className="flex items-center gap-2 px-4 py-3 font-semibold"><Users className="size-4 text-muted-foreground" />{n}</li>)}
        </ul>
        {isOrg && (
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild variant="hero" className="h-12 flex-1"><Link to="/">Finish your plan</Link></Button>
            <GuestListButton g={g} creds={creds} refresh={refresh} />
          </div>
        )}
      </div>
    </main>
  );
}

function GroupBoard({ g, creds, refresh, reviewRequested = false }: { g: GroupView; creds: GroupCreds; refresh: () => void; reviewRequested?: boolean }) {
  const me = g.me!;
  const isOrg = me.isOrganizer;
  const finalized = g.status === "finalized";
  const [reviewOpen, setReviewOpen] = useState(reviewRequested);
  // Finalized trips open on the Final plan; the tab disappears again if voting is reopened.
  const [tab, setTab] = useState(finalized ? "final" : "vote");
  useEffect(() => { setTab((t) => (finalized ? "final" : t === "final" || t === "booking" ? "vote" : t)); }, [finalized]);
  useEffect(() => { if (reviewRequested) setReviewOpen(true); }, [reviewRequested]);
  const add = useServerFn(addPoll);
  const upd = useServerFn(updatePoll);
  const vote = useServerFn(castVote);
  const like = useServerFn(likeActivity);
  const saveTrip = useServerFn(updateGroupTrip);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Organizer edits to the plan are saved to the group (debounced) so everyone sees the same costs.
  const onPlanChange = (t: TripState) => {
    if (!isOrg || finalized) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveTrip({ data: { ...creds, trip: withoutGroupActivities(t) as unknown as Record<string, unknown> } }).then(refresh, () => toast.error("Couldn't save your changes."));
    }, 800);
  };
  const url = typeof window !== "undefined" ? groupLink(window.location.origin, g.id, g.inviteKey) : "";

  const run = async (p: Promise<unknown>, ok?: string) => {
    try {
      await p;
      if (ok) toast.success(ok);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  const hooks: VoteHooks = {
    canAdd: isOrg && !finalized,
    has: (kind, refId) => g.polls.some((p) => p.kind === kind && p.refId === refId),
    add: (kind, refId, label) => run(add({ data: { ...creds, kind, refId, label } }), "Added to the vote"),
    like: (refId) => activityLike(g.polls, refId),
    toggleLike: (refId, on) => run(like({ data: { ...creds, refId, on } })),
  };
  const lockSig = g.polls.filter((p) => p.locked).map((p) => p.id).sort().join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const actSig = JSON.stringify(g.activities);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const planned = useMemo(() => applyLocks(withGroupActivities(g.trip, g.activities), g.polls), [g.trip, lockSig, actSig]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groupActs = useMemo(() => g.activities.map(toActivity), [actSig]);
  const groupHooks = useGroupActivityHooks(g, creds, refresh);
  const bookings = bookingRows(g.polls, g.bookings ?? [], g.members.find((m) => m.isOrganizer)?.id ?? null);
  const currentPlan = finalized ? applyBookings(planned, bookings) : planned;
  const bookingCosts = bookingSummary(planned, bookings);
  const ranked = rankPolls(g.polls);
  const pending = pendingVoters(g.members, g.polls);

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(msg);
    } catch {
      toast.message(text);
    }
  };

  return (
    <main className="min-h-screen">
      <Tabs value={tab} onValueChange={setTab}>
        <div className={cn("mx-auto max-w-5xl px-4 pt-6", tab === "final" && "print:hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-primary">Voting · {tripTypeLabel(g.trip.input.tripType)}</p>
              <h1 className="text-3xl font-extrabold sm:text-4xl">{g.trip.input.destination}</h1>
              <p className="text-sm text-muted-foreground">You're in as <strong>{me.name}</strong>{isOrg ? " · organizer" : ""}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isOrg && <GuestListButton g={g} creds={creds} refresh={refresh} />}
              {isOrg && <Button variant={finalized ? "outline" : "hero"} className="rounded-full" onClick={() => setReviewOpen(true)}><Lock className="size-4" />{finalized ? "Final results" : "Review & lock results"}</Button>}
              <Button variant="outline" className="rounded-full" onClick={() => copy(url, "Invite link copied!")}>
                <Copy className="size-4" />Copy invite link
              </Button>
            </div>
          </div>
          {finalized && <div role="status" className="mt-4 flex items-center gap-2 rounded-2xl bg-secondary p-3 text-sm font-semibold"><Lock className="size-4 text-primary" />Voting closed. This is the final plan.</div>}
          <TabsList className="mt-4 w-full justify-start overflow-x-auto rounded-full sm:w-auto">
            {finalized && <TabsTrigger value="final" className="rounded-full">Final plan</TabsTrigger>}
            <TabsTrigger value="vote" className="rounded-full">Vote</TabsTrigger>
            <TabsTrigger value="top" className="rounded-full">Top picks</TabsTrigger>
            <TabsTrigger value="guests" className="rounded-full">Guests ({g.members.length})</TabsTrigger>
            <TabsTrigger value="plan" className="rounded-full">Trip plan</TabsTrigger>
            <TabsTrigger value="pay" className="rounded-full">Payments</TabsTrigger>
            {finalized && <TabsTrigger value="booking" className="rounded-full">Booking</TabsTrigger>}
          </TabsList>
        </div>

        {finalized && <TabsContent value="final"><FinalPlan g={g} trip={currentPlan} rows={bookings} url={url} copy={copy} creds={creds} refresh={refresh} /></TabsContent>}

        <TabsContent value="vote" className="mx-auto max-w-5xl px-4 pb-16">
          {g.polls.length === 0 ? (
            <Empty isOrg={isOrg} />
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {g.polls.map((p) => (
                <PollCard
                  key={p.id}
                  p={p}
                  isOrg={isOrg}
                  finalized={finalized}
                  onVote={(c) => run(vote({ data: { ...creds, pollId: p.id, choice: c } }))}
                  onUpdate={(patch) => run(upd({ data: { ...creds, pollId: p.id, ...patch } }))}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="top" className="mx-auto max-w-5xl px-4 pb-16">
          <p className="mt-4 text-sm text-muted-foreground">Ranked by votes: Yes = 2 points, Maybe = 1. Locked picks go straight into the cost calculator and itinerary.</p>
          {ranked.length === 0 ? <Empty isOrg={isOrg} /> : (
            <ol className="mt-4 space-y-2">
              {ranked.map((p, i) => (
                <li key={p.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border-2 bg-card p-4 shadow-card", p.locked ? "border-primary" : "border-transparent")}>
                  <span className="grid size-8 place-items-center rounded-full bg-secondary font-bold">{i === 0 ? <Trophy className="size-4 text-primary" /> : i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-semibold">{kindIcon[p.kind]}{p.label}</p>
                    <p className="text-sm text-muted-foreground">{p.counts.yes} yes · {p.counts.maybe} maybe · {p.counts.no} no</p>
                  </div>
                  {p.locked && <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground"><Lock className="size-3" />Locked in</span>}
                  {p.notPicked && <span className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">Not picked</span>}
                  {isOrg && !finalized && (
                    <Button size="sm" variant={p.locked ? "outline" : "hero"} className="rounded-full" onClick={() => run(upd({ data: { ...creds, pollId: p.id, locked: !p.locked } }), p.locked ? "Unlocked" : "Locked in")}>
                      {p.locked ? <><Unlock className="size-4" />Unlock</> : <><Lock className="size-4" />Lock in</>}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </TabsContent>

        <TabsContent value="guests" className="mx-auto max-w-5xl px-4 pb-16">
          <ul className="mt-4 divide-y rounded-2xl bg-card shadow-card">
            {g.members.map((m) => {
              const waiting = pending.some((x) => x.id === m.id);
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="flex items-center gap-2 font-semibold">
                    {m.isOrganizer ? <Crown className="size-4 text-primary" /> : <Users className="size-4 text-muted-foreground" />}
                    {m.name}{m.id === me.id ? " (you)" : ""}
                  </span>
                  <span className={cn("text-sm", waiting ? "text-destructive" : "text-muted-foreground")}>
                    {waiting ? "Hasn't voted yet" : <span className="inline-flex items-center gap-1"><Check className="size-4" />All caught up</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">Anyone with the link who hasn't joined won't appear here yet.</p>
          <Button
            variant="outline"
            className="mt-3 rounded-full"
            onClick={() => copy(reminderMessage(pending.map((m) => m.name), g.trip.input.destination, url), "Reminder copied — paste it in your group chat")}
          >
            <Copy className="size-4" />Copy reminder message
          </Button>
        </TabsContent>

        <TabsContent value="plan">
          <p className="mx-auto max-w-5xl px-4 pt-4 text-sm text-muted-foreground">
            {isOrg ? "Your changes save for the whole group. Tap “Add to vote” on a flight or stay to put it to the group. A thumbs-up on an activity puts it in the vote too." : "The organizer edits the plan. You can thumbs-up activities and add your own here, and vote on everything in the Vote tab."}
          </p>
          <TripPlanner key={`${lockSig}:${g.status}:${g.trip.input.people}:${g.trip.covered ?? ""}:${JSON.stringify(g.bookings ?? [])}`} initial={currentPlan} vote={hooks} readOnly={!isOrg || finalized} resultsClosed={finalized} onChange={onPlanChange} group={groupHooks} groupActivities={finalized ? currentPlan.suggestions.activities.filter((a) => a.source === "group") : groupActs} />
          {groupHooks.dialog}
        </TabsContent>

        <TabsContent value="pay" className="mx-auto max-w-5xl px-4 pb-16">
          <PaymentsPanel g={g} creds={creds} trip={currentPlan} refresh={refresh} copy={copy} url={url} bookingIncrease={finalized && bookingCosts.higher ? bookingCosts.difference : 0} />
        </TabsContent>
        {finalized && <TabsContent value="booking" className="mx-auto max-w-5xl px-4 pb-16"><BookingChecklist g={g} creds={creds} trip={planned} rows={bookings} /></TabsContent>}
      </Tabs>
      {isOrg && <LockResultsReview g={g} creds={creds} refresh={refresh} open={reviewOpen} onOpenChange={setReviewOpen} />}
    </main>
  );
}

function Empty({ isOrg }: { isOrg: boolean }) {
  return (
    <p className="mt-6 rounded-2xl bg-muted/50 p-6 text-center text-muted-foreground">
      {isOrg ? "Nothing to vote on yet. Open “Trip plan” and tap “Add to vote” on stays, flights or activities." : "The organizer hasn't added anything to vote on yet. Check back soon."}
    </p>
  );
}

function PollCard({ p, isOrg, finalized, onVote, onUpdate }: {
  p: PollView; isOrg: boolean; finalized: boolean; onVote: (c: Choice) => void;
  onUpdate: (patch: { deadline?: string | null; anonymous?: boolean; remove?: boolean }) => void;
}) {
  const closed = isClosed(p.deadline);
  const label = closesInLabel(p.deadline);
  const total = p.counts.yes + p.counts.maybe + p.counts.no;
  return (
    <div className={cn("rounded-2xl border-2 bg-card p-4 shadow-card", p.locked ? "border-primary" : "border-transparent")}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold">{kindIcon[p.kind]}{p.label}</p>
        <div className="flex shrink-0 flex-wrap justify-end gap-1 text-xs font-semibold">
          {p.locked && <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-primary-foreground"><Lock className="size-3" />Locked</span>}
          {p.notPicked && <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Not picked</span>}
          {label && <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", closed ? "bg-muted text-muted-foreground" : "bg-secondary text-secondary-foreground")}><Clock className="size-3" />{label}</span>}
          {p.anonymous && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-muted-foreground"><EyeOff className="size-3" />Anonymous</span>}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label={`Vote on ${p.label}`}>
        {choices.map((c) => {
          const on = p.myChoice === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={closed || p.locked || p.notPicked || finalized}
              onClick={() => onVote(c.id)}
              className={cn("rounded-xl border-2 px-2 py-2 text-sm font-semibold transition disabled:opacity-60", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted/40 hover:border-ring")}
            >
              {c.label} <span className="opacity-75">{p.counts[c.id]}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
        {total > 0 && <div className="flex h-full">
          <div className="bg-primary" style={{ width: `${(p.counts.yes / total) * 100}%` }} />
          <div className="bg-accent" style={{ width: `${(p.counts.maybe / total) * 100}%` }} />
        </div>}
      </div>
      {!p.anonymous && p.voters.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {choices.map((c) => {
            const names = p.voters.filter((v) => v.choice === c.id).map((v) => v.name);
            return names.length ? `${c.label}: ${names.join(", ")}` : null;
          }).filter(Boolean).join(" · ")}
        </p>
      )}
      {isOrg && !finalized && (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">Deadline</span>
            <Input
              type="date"
              className="h-8 w-auto"
              value={p.deadline ? p.deadline.slice(0, 10) : ""}
              onChange={(e) => onUpdate({ deadline: e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : null })}
            />
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={p.anonymous} onCheckedChange={(v) => onUpdate({ anonymous: v })} />
            <span className="text-muted-foreground">Anonymous</span>
          </label>
          <Button size="sm" variant="ghost" className="ml-auto rounded-full" onClick={() => onUpdate({ remove: true })}>
            <Trash2 className="size-4" />Remove
          </Button>
        </div>
      )}
    </div>
  );
}
