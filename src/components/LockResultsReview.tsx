import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Lock, RefreshCw, Trophy, Unlock, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { finalizeGroupResults, reopenGroupResults } from "@/lib/group-results.functions";
import { defaultResultPicks, flightPollGroups, pollRevision, projectResults } from "@/lib/group-results";
import { groupLink, pendingVoters, rankPolls, reminderMessage, withGroupActivities, type GroupView, type PollView } from "@/lib/group";
import { calcTotals, usd } from "@/lib/trip";
import type { GroupCreds } from "@/lib/group-store";
import { cn } from "@/lib/utils";

export function LockResultsReview({ g, creds, refresh, open, onOpenChange }: {
  g: GroupView;
  creds: GroupCreds;
  refresh: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const finalize = useServerFn(finalizeGroupResults);
  const reopen = useServerFn(reopenGroupResults);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const finalized = g.status === "finalized";
  const base = useMemo(() => withGroupActivities(g.trip, g.activities), [g]);
  const defaults = useMemo(() => defaultResultPicks(base, g.polls, base.input.people), [base, g.polls]);
  const projected = useMemo(() => projectResults(base, g.polls, selected), [base, g.polls, selected]);
  const estimate = projected.ok ? calcTotals(projected.trip) : null;
  const pending = pendingVoters(g.members, g.polls);
  const stays = rankPolls(g.polls.filter((p) => p.kind === "stay"));
  const flights = flightPollGroups(base.input, g.polls);
  const activities = g.polls.filter((p) => p.kind === "activity");

  // Poll refreshes can change the vote counts while this dialog is open; never reset the organizer's choices then.
  useEffect(() => {
    if (open) {
      setSelected(defaults.selectedPollIds);
      setError(null);
      setConfirmReopen(false);
    }
    // The defaults are intentionally read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selectOne = (ids: string[], id: string) => setSelected((old) => [...old.filter((x) => !ids.includes(x)), id]);
  const toggleActivity = (id: string) => setSelected((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]);

  const confirm = async () => {
    if (!projected.ok) return;
    setBusy(true);
    setError(null);
    try {
      await finalize({ data: {
        ...creds,
        expectedTrip: (g.reviewSource ?? g.trip) as unknown as Record<string, unknown>,
        expectedPolls: pollRevision(g.polls),
        selectedPollIds: selected,
      } });
      toast.success("Results locked. Voting is now closed.");
      onOpenChange(false);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't lock the results. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  };

  const reopenVoting = async () => {
    setBusy(true);
    setError(null);
    try {
      await reopen({ data: { ...creds, status: "voting" } });
      toast.success("Voting reopened. The previous plan is restored.");
      onOpenChange(false);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reopen voting.");
    } finally {
      setBusy(false);
    }
  };

  const copyReminder = async () => {
    const url = groupLink(window.location.origin, g.id, g.inviteKey);
    try {
      await navigator.clipboard.writeText(reminderMessage(pending.map((m) => m.name), g.trip.input.destination, url));
      toast.success("Reminder copied");
    } catch {
      toast.message("Copy the reminder from the Guests tab.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) setConfirmReopen(false); } }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {confirmReopen ? (
          <>
            <DialogHeader>
              <DialogTitle>Reopen voting?</DialogTitle>
              <DialogDescription>This restores the plan from before the results were locked and reopens every vote. Your recorded payments stay in place, so check the amounts against the restored costs.</DialogDescription>
            </DialogHeader>
            {g.payments.length > 0 && <p className="rounded-2xl bg-secondary p-3 text-sm">This group has {g.payments.length} recorded payment{g.payments.length === 1 ? "" : "s"}. They are not changed or deleted.</p>}
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setConfirmReopen(false)}>Keep final results</Button>
              <Button variant="hero" disabled={busy} onClick={() => void reopenVoting()}><Unlock className="size-4" />{busy ? "Reopening…" : "Reopen voting"}</Button>
            </DialogFooter>
          </>
        ) : finalized ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Lock className="size-5 text-primary" />Final results</DialogTitle>
              <DialogDescription>Voting is closed. This is the final plan. Reopen it if the group needs to choose again.</DialogDescription>
            </DialogHeader>
            <div className="rounded-2xl bg-secondary p-4 text-sm">
              <p className="font-semibold">Per-person estimate: {usd(calcTotals(base).perPerson)}</p>
              <p className="mt-1 text-muted-foreground">The saved plan and its selected options are what guests see.</p>
            </div>
            <ul className="space-y-2">
              {g.polls.filter((p) => p.locked).map((p) => <li key={p.id} className="flex items-center gap-2 rounded-xl border p-3 text-sm"><Trophy className="size-4 text-primary" />{p.label}</li>)}
            </ul>
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Close</Button>
              <Button variant="hero" disabled={busy} onClick={() => setConfirmReopen(true)}><RefreshCw className="size-4" />Reopen voting</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Lock className="size-5 text-primary" />Review and lock results</DialogTitle>
              <DialogDescription>Choose the final stay, one flight per departure city, and the activities to keep. Locking closes voting and saves this plan for everyone.</DialogDescription>
            </DialogHeader>

            {pending.length > 0 && (
              <div className="rounded-2xl bg-secondary p-3 text-sm">
                <p className="flex items-center gap-2 font-semibold"><Users className="size-4" />{pending.length} guest{pending.length === 1 ? " has" : "s have"}n't voted on every open option yet.</p>
                <Button variant="link" className="mt-1 h-auto p-0 text-xs" onClick={() => void copyReminder()}><Copy className="size-3" />Copy a reminder</Button>
              </div>
            )}
            {defaults.ties.length > 0 && (
              <div role="alert" className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p className="font-semibold">Some options are tied. Choose the winner before locking.</p>
                <ul className="mt-1 list-disc pl-5 text-muted-foreground">{defaults.ties.map((tie) => <li key={tie}>{tie === "stay" ? "Place to stay" : `Flights from ${tie.slice("flight:".length)}`}</li>)}</ul>
              </div>
            )}

            {stays.length > 0 && <section>
              <h3 className="font-extrabold">Place to stay <span className="text-sm font-normal text-muted-foreground">(choose one)</span></h3>
              <div className="mt-2 space-y-2">{stays.map((p) => <Option key={p.id} p={p} name="stay" checked={selected.includes(p.id)} onChange={() => selectOne(stays.map((x) => x.id), p.id)} />)}</div>
            </section>}

            {flights.map(({ city, polls }) => <section key={city}>
              <h3 className="font-extrabold">Flights from {city} <span className="text-sm font-normal text-muted-foreground">(choose one)</span></h3>
              <div className="mt-2 space-y-2">{rankPolls(polls).map((p) => <Option key={p.id} p={p} name={`flight-${city}`} checked={selected.includes(p.id)} onChange={() => selectOne(polls.map((x) => x.id), p.id)} />)}</div>
            </section>)}

            {activities.length > 0 && <section>
              <h3 className="font-extrabold">Activities <span className="text-sm font-normal text-muted-foreground">(keep any you want)</span></h3>
              <p className="mt-1 text-xs text-muted-foreground">Options with Yes votes from at least half of everyone invited are preselected.</p>
              <div className="mt-2 space-y-2">{activities.map((p) => <Option key={p.id} p={p} name={`activity-${p.id}`} checked={selected.includes(p.id)} onChange={() => toggleActivity(p.id)} checkbox />)}</div>
            </section>}

            {stays.length === 0 && flights.length === 0 && activities.length === 0 && <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">There are no vote options yet. Add options in Trip plan first.</p>}

            <div className="rounded-2xl bg-ink p-4 text-ink-foreground" aria-live="polite">
              {estimate ? <>
                <p className="text-xs uppercase tracking-wider opacity-75">Projected per-person estimate</p>
                <p className="mt-1 font-display text-3xl font-extrabold text-sunset">{usd(estimate.perPerson)}</p>
                <p className="mt-1 text-xs opacity-75">Est. total {usd(estimate.total)} · {estimate.payers} paying of {estimate.people}</p>
              </> : <p className="text-sm">Complete the required choices to see the final estimate.</p>}
            </div>
            {!projected.ok && <p role="alert" className="text-sm font-semibold text-destructive">{projected.error}</p>}
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button variant="hero" disabled={busy || !projected.ok || g.polls.length === 0} onClick={() => void confirm()}><Lock className="size-4" />{busy ? "Locking…" : "Lock results and close voting"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Option({ p, name, checked, onChange, checkbox = false }: { p: Pick<PollView, "id" | "label" | "counts">; name: string; checked: boolean; onChange: () => void; checkbox?: boolean }) {
  return (
    <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 p-3 text-sm transition", checked ? "border-primary bg-primary/5" : "border-border bg-card")}>
      <input type={checkbox ? "checkbox" : "radio"} name={name} checked={checked} onChange={onChange} className="size-4 shrink-0 accent-primary" />
      <span className="min-w-0 flex-1 font-semibold">{p.label}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{p.counts.yes} yes · {p.counts.maybe} maybe · {p.counts.no} no</span>
    </label>
  );
}
