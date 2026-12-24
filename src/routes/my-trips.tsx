import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Copy, Pencil, Plus, Trash2, ArrowRight, MapPin, CalendarDays, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { SignInPrompt, useTripAuth } from "@/components/TripAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { changeOwnedTrip, listOwnedTrips } from "@/lib/persistence.functions";
import { getProfile, updateProfile } from "@/lib/profile.functions";
import { activeTripId, setActiveTripId } from "@/lib/persistence";

export const Route = createFileRoute("/my-trips")({
  head: () => ({ meta: [{ title: "My trips — Tripful" }, { name: "description", content: "Continue planning, rename and manage your saved Tripful trips." }, { property: "og:title", content: "My trips — Tripful" }, { property: "og:description", content: "Your saved group trips, ready when you are." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: MyTrips,
});
function MyTrips() {
  const { user, ready, error: authError } = useTripAuth();
  const list = useServerFn(listOwnedTrips);
  const change = useServerFn(changeOwnedTrip);
  const profileFn = useServerFn(getProfile);
  const saveProfile = useServerFn(updateProfile);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const trips = useQuery({ queryKey: ["my-trips", user?.id], queryFn: () => list(), enabled: ready && Boolean(user) });
  const profile = useQuery({ queryKey: ["profile", user?.id], queryFn: () => profileFn(), enabled: ready && Boolean(user) });
  const [edit, setEdit] = useState<{ id: string; name: string; action: "rename" | "delete" } | null>(null);
  const [name, setName] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [reopen, setReopen] = useState<{ id: string; name: string; status: "draft" | "voting"; hasPayments: boolean } | null>(null);
  async function act(id: string, action: "rename" | "duplicate" | "delete" | "status", status?: "draft" | "voting" | "finalized", confirmReopen = false) {
    setBusy(true);
    try {
      const result = await change({ data: { id, action, ...(action === "rename" ? { name } : {}), ...(status ? { status } : {}), ...(confirmReopen ? { confirmReopen: true } : {}) } });
      if ("reviewGroupId" in result && result.reviewGroupId) {
        await navigate({ to: "/group/$id", params: { id: result.reviewGroupId }, search: { review: true } });
        return;
      }
      if ("reopenGroupId" in result && result.reopenGroupId && status && status !== "finalized") {
        const tripName = trips.data?.find((t) => t.id === id)?.name ?? "this trip";
        setReopen({ id, name: tripName, status, hasPayments: "hasPayments" in result && result.hasPayments === true });
        return;
      }
      if (action === "delete" && activeTripId() === id) setActiveTripId(null);
      setEdit(null); setReopen(null); await queryClient.invalidateQueries({ queryKey: ["my-trips"] });
      toast.success(action === "duplicate" ? "Trip duplicated" : action === "delete" ? "Trip deleted" : "Trip updated");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not update trip."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-5xl px-4 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">{profile.data?.display_name ? `${profile.data.display_name}'s travel plans` : "Your travel plans"}</p><h1 className="text-4xl font-extrabold">My trips</h1></div><Button asChild><Link to="/" search={{ new: true }}><Plus className="size-4" />New trip</Link></Button></div>
    {!ready ? <p role="status" className="mt-8">Loading your account…</p> : !user ? <div className="mt-8"><SignInPrompt heading="Sign in to see your trips" /></div> : <>
      <Button variant="ghost" className="mt-3 px-0" onClick={() => { setDisplayName(profile.data?.display_name ?? ""); setProfileOpen(true); }}><UserRound className="size-4" />Edit profile</Button>
      {authError && <p role="alert" className="text-destructive">{authError}</p>}
      {trips.isPending ? <p role="status" className="mt-8 flex items-center gap-2"><Loader2 className="size-4 animate-spin" />Loading trips…</p> : trips.isError ? <div className="mt-8"><p role="alert">Couldn't load your trips.</p><Button variant="outline" onClick={() => void trips.refetch()}>Try again</Button></div> : !trips.data?.length ? <div className="border-t border-border mt-8 py-12"><h2 className="text-xl font-bold">No trips yet</h2><p className="mt-2 text-muted-foreground">Where are you heading next?</p></div> : <div className="mt-6 grid gap-4 md:grid-cols-2">
        {trips.data.map((trip) => <article key={trip.id} className="rounded-lg border border-border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="break-words text-xl font-bold">{trip.name}</h2><Select value={trip.status} disabled={busy} onValueChange={(v) => { if (v === "draft" || v === "voting" || v === "finalized") void act(trip.id, "status", v); }}><SelectTrigger aria-label={`Status for ${trip.name}`} className="w-28 h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="draft">Draft</SelectItem><SelectItem value="voting">Voting</SelectItem><SelectItem value="finalized">Finalized</SelectItem></SelectContent></Select></div>
          <p className="mt-3 flex items-center gap-1.5 text-sm"><MapPin className="size-4 text-primary" />{trip.destination || "Destination undecided"}</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDays className="size-4" />{trip.check_in || "Dates undecided"}{trip.check_out ? ` → ${trip.check_out}` : ""}</p>
          <p className="mt-3 text-xs text-muted-foreground">Last edited {new Date(trip.updated_at).toLocaleString()}</p>
          <div className="mt-4 flex items-center gap-1"><Button asChild className="mr-auto"><Link to="/" search={{ resume: trip.id }}>Continue<ArrowRight className="size-4" /></Link></Button><Button variant="ghost" size="icon" title="Rename" aria-label={`Rename ${trip.name}`} disabled={busy} onClick={() => { setName(trip.name); setEdit({ ...trip, action: "rename" }); }}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" title="Duplicate" aria-label={`Duplicate ${trip.name}`} disabled={busy} onClick={() => void act(trip.id, "duplicate")}><Copy className="size-4" /></Button><Button variant="ghost" size="icon" title="Delete" aria-label={`Delete ${trip.name}`} disabled={busy} onClick={() => setEdit({ ...trip, action: "delete" })}><Trash2 className="size-4" /></Button></div>
        </article>)}
      </div>}
    </>}
    <Dialog open={Boolean(edit)} onOpenChange={(open) => { if (!open && !busy) setEdit(null); }}><DialogContent><DialogHeader><DialogTitle>{edit?.action === "delete" ? "Delete this trip?" : "Rename trip"}</DialogTitle></DialogHeader>{edit?.action === "delete" ? <p>This removes “{edit.name}” from your saved trips. Existing shared copies are unchanged.</p> : <Input aria-label="Trip name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}<DialogFooter><Button variant="outline" disabled={busy} onClick={() => setEdit(null)}>Cancel</Button><Button disabled={busy || (edit?.action === "rename" && !name.trim())} onClick={() => { if (edit) void act(edit.id, edit.action); }}>{busy ? "Saving…" : edit?.action === "delete" ? "Delete trip" : "Save name"}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={Boolean(reopen)} onOpenChange={(open) => { if (!open && !busy) setReopen(null); }}><DialogContent><DialogHeader><DialogTitle>Reopen voting for {reopen?.name}?</DialogTitle></DialogHeader><p>This restores the plan from before the results were locked and reopens the group&apos;s votes.</p>{reopen?.hasPayments && <p className="rounded-2xl bg-secondary p-3 text-sm">Payments are already recorded. They stay in place, so check the amounts against the restored costs.</p>}<DialogFooter><Button variant="outline" disabled={busy} onClick={() => setReopen(null)}>Keep final results</Button><Button disabled={busy} onClick={() => { if (reopen) void act(reopen.id, "status", reopen.status, true); }}>{busy ? "Reopening…" : "Reopen voting"}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={profileOpen} onOpenChange={setProfileOpen}><DialogContent><DialogHeader><DialogTitle>Your profile</DialogTitle></DialogHeader><label className="space-y-2 text-sm font-medium">Display name<Input value={displayName} maxLength={100} onChange={(e) => setDisplayName(e.target.value)} /></label><DialogFooter><Button disabled={busy} onClick={async () => { setBusy(true); try { await saveProfile({ data: { displayName } }); await queryClient.invalidateQueries({ queryKey: ["profile"] }); setProfileOpen(false); toast.success("Profile saved"); } catch { toast.error("Could not save your profile."); } finally { setBusy(false); } }}>Save profile</Button></DialogFooter></DialogContent></Dialog>
  </main>;
}