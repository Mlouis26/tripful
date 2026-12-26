import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Check, Copy, Loader2, MessageSquare, Pencil, Share2, Trash2, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useTripAuth } from "@/components/TripAuth";
import { loadCreds, saveCreds, type GroupCreds } from "@/lib/group-store";
import { getProfile } from "@/lib/profile.functions";
import { groupLink } from "@/lib/group";
import { addGuestToList, claimLegacyGroup, ensureTripGroup, findTripGroup, listGuests, removeGuestFromList, renameGroupOrganizer, updateGuestOnList } from "@/lib/guests.functions";
import { checkGuest, cleanName, formatUsPhone, groupSmsLink, GUEST_NAME_MAX, headcount, inviteText, MAX_GUESTS, PHONE_NOTE, smsLink, type Guest, type GuestErrors } from "@/lib/guests";

export type GuestListInfo = { groupId: string | null; headcount: number; covered: number };
export type GuestListSource =
  /** A saved trip: its group is created the first time a guest is added or the link is shared. */
  | { kind: "trip"; currentTripId: () => string | null; saveTrip: () => Promise<string | null>; trip: () => Record<string, unknown>; planReady: boolean }
  /** The group page, opened by its organizer. */
  | { kind: "group"; groupId: string; creds: GroupCreds; hasOwner: boolean };

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message && !/unauthorized/i.test(e.message) ? e.message : fallback);

/** "Who's coming?": the organizer's guest list and the ways to share the one invite link. Signed-in organizer only. */
export function GuestListPanel({ source, destination, onChange, onSkip }: {
  source: GuestListSource; destination: string;
  onChange?: ((info: GuestListInfo) => void) | undefined; onSkip?: (() => void) | undefined;
}) {
  const find = useServerFn(findTripGroup);
  const ensureFn = useServerFn(ensureTripGroup);
  const claim = useServerFn(claimLegacyGroup);
  const list = useServerFn(listGuests);
  const add = useServerFn(addGuestToList);
  const update = useServerFn(updateGuestOnList);
  const remove = useServerFn(removeGuestFromList);
  const rename = useServerFn(renameGroupOrganizer);
  const profile = useServerFn(getProfile);

  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [organizer, setOrganizer] = useState("");
  const [savedOrganizer, setSavedOrganizer] = useState("");
  const [organizerError, setOrganizerError] = useState<string | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<GuestErrors>({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string; phone: string; errors: GuestErrors } | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [ios, setIos] = useState(false);
  const pending = useRef<Promise<string> | null>(null);
  // The secret part of the invite link. It changes when a guest who had joined is removed.
  const [inviteKey, setInviteKey] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);
  const applyKey = (k: string | null) => { keyRef.current = k; setInviteKey(k); };
  const auth = useTripAuth();
  const accountName = useRef<unknown>(null);
  accountName.current = auth.user?.user_metadata["full_name"] ?? auth.user?.user_metadata["name"];
  const src = useRef(source);
  src.current = source;
  const notify = useRef(onChange);
  notify.current = onChange;

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent));
    let off = false;
    const load = async (id: string) => {
      const r = await list({ data: { groupId: id } });
      if (off) return;
      setGroupId(id); setOrganizer(r.organizerName); setSavedOrganizer(r.organizerName); setGuests(r.guests); applyKey(r.inviteKey);
    };
    void (async () => {
      try {
        const s = src.current;
        if (s.kind === "group") {
          if (!s.hasOwner) await claim({ data: { groupId: s.groupId, memberId: s.creds.memberId, token: s.creds.token } });
          await load(s.groupId);
        } else {
          const tripId = s.currentTripId();
          const found = tripId ? await find({ data: { tripId } }) : null;
          if (found) {
            // A plan exists here but never reached the group (a failed save, a closed tab): put it there now.
            if (!found.planReady && s.planReady) {
              const pass = savedPass(found.groupId);
              saveCreds(await ensureFn({ data: { tripId: tripId ?? "", organizerName: "Organizer", trip: s.trip(), planReady: true, attach: false, ...(pass ? { creds: pass } : {}) } }));
            }
            await load(found.groupId);
          }
          else {
            const p = await profile().catch(() => null);
            // The name on the account, when it has one; otherwise the organizer types it.
            const meta: unknown = accountName.current;
            const known = p?.display_name || (typeof meta === "string" ? meta : "");
            if (!off && known) setOrganizer((v) => v || cleanName(known).slice(0, GUEST_NAME_MAX));
          }
        }
      } catch (e) {
        if (!off) setLoadError(message(e, "Couldn't load your guest list. Refresh to try again."));
      } finally {
        if (!off) setReady(true);
      }
    })();
    return () => { off = true; };
    // Loaded once for this panel; the server functions are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coveredCount = guests.filter((g) => g.covered).length;
  useEffect(() => {
    if (ready) notify.current?.({ groupId, headcount: headcount(guests), covered: coveredCount });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, groupId, guests.length, coveredCount]);

  /** The trip's one group: made on first need, reused ever after. */
  function ensure(): Promise<string> {
    if (groupId) return Promise.resolve(groupId);
    pending.current ??= (async () => {
      const s = src.current;
      if (s.kind !== "trip") throw new Error("Couldn't load your guest list. Refresh to try again.");
      const mine = cleanName(organizer);
      if (!mine) {
        setOrganizerError("Add your name first, so guests know who invited them.");
        throw new Error("Add your name first.");
      }
      const tripId = await s.saveTrip().catch(() => null);
      if (!tripId) throw new Error("Couldn't save your trip. Check your connection and try again.");
      const c = await ensureFn({ data: { tripId, organizerName: mine, trip: s.trip(), planReady: s.planReady, attach: false } });
      saveCreds({ groupId: c.groupId, memberId: c.memberId, token: c.token });
      applyKey(c.inviteKey);
      setGroupId(c.groupId); setSavedOrganizer(mine);
      return c.groupId;
    })().finally(() => { pending.current = null; });
    return pending.current;
  }

  async function saveOrganizer() {
    const mine = cleanName(organizer);
    setOrganizerError(null);
    if (!groupId || mine === savedOrganizer) return;
    if (!mine) { setOrganizer(savedOrganizer); return; }
    try {
      await rename({ data: { groupId, name: mine } });
      setSavedOrganizer(mine);
    } catch (e) {
      setOrganizerError(message(e, "Couldn't save your name."));
    }
  }

  async function addGuest() {
    const checked = checkGuest({ name, phone }, guests, organizer);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});
    setBusy(true);
    try {
      const id = await ensure();
      const g = await add({ data: { groupId: id, name: checked.name, phone } });
      setGuests((gs) => [...gs, g]);
      setName(""); setPhone("");
    } catch (e) {
      setErrors({ list: message(e, "Couldn't add that guest. Try again.") });
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!editing || !groupId) return;
    const checked = checkGuest({ name: editing.name, phone: editing.phone }, guests, organizer, editing.id);
    if (!checked.ok) return setEditing({ ...editing, errors: checked.errors });
    try {
      await update({ data: { groupId, guestId: editing.id, name: checked.name, phone: editing.phone } });
      setGuests((gs) => gs.map((g) => (g.id === editing.id ? { ...g, name: checked.name, phone: checked.phone } : g)));
      setEditing(null);
    } catch (e) {
      setEditing({ ...editing, errors: { list: message(e, "Couldn't save that guest.") } });
    }
  }

  async function setCovered(g: Guest, covered: boolean) {
    if (!groupId) return;
    setGuests((gs) => gs.map((x) => (x.id === g.id ? { ...x, covered } : x)));
    try {
      await update({ data: { groupId, guestId: g.id, covered } });
    } catch (e) {
      setGuests((gs) => gs.map((x) => (x.id === g.id ? { ...x, covered: !covered } : x)));
      toast.error(message(e, "Couldn't save that change."));
    }
  }

  async function removeGuest(g: Guest) {
    if (!groupId) return;
    if (g.joined && !window.confirm(`Remove ${g.name}? They already joined, so their votes and suggestions are removed too. Your invite link will change, so they can't rejoin with the old one.`)) return;
    try {
      const r = await remove({ data: { groupId, guestId: g.id } });
      setGuests((gs) => gs.filter((x) => x.id !== g.id));
      if (r.inviteKey) {
        applyKey(r.inviteKey);
        toast.message(`${g.name} was removed and your invite link changed.`, { description: "The old link no longer lets anyone join. Share the new one with guests who haven't joined yet." });
      }
    } catch (e) {
      toast.error(message(e, "Couldn't remove that guest."));
    }
  }

  const linkFor = (id: string) => groupLink(window.location.origin, id, keyRef.current);
  const url = groupId && typeof window !== "undefined" ? groupLink(window.location.origin, groupId, inviteKey) : null;
  const body = url ? inviteText(destination, url) : "";
  const numbers = guests.flatMap((g) => (g.phone ? [g.phone] : []));

  async function copyLink() {
    try {
      const link = linkFor(await ensure());
      try {
        await navigator.clipboard.writeText(link);
        toast.success("Invite link copied!", { description: "Guests join with just their name." });
      } catch {
        toast.message("Your invite link is ready below. Press and hold it to copy.");
      }
    } catch (e) {
      toast.error(message(e, "Couldn't create the invite link. Try again."));
    }
  }
  async function shareLink() {
    try {
      const link = linkFor(await ensure());
      await navigator.share({ title: `${destination} trip`, text: inviteText(destination, link) });
    } catch (e) {
      // Closing the share menu is not an error.
      if (e instanceof Error && e.name !== "AbortError" && e.name !== "NotAllowedError") toast.error(message(e, "Couldn't open the share menu. Copy the link instead."));
    }
  }

  const onEnter = (run: () => void) => (e: React.KeyboardEvent) => {
    // This panel can sit inside the planning form: Enter adds a guest, it never builds the trip.
    if (e.key === "Enter") { e.preventDefault(); run(); }
  };

  if (!ready) return <section className="rounded-2xl border border-border p-4"><p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading your guest list…</p></section>;
  if (loadError) return <section className="rounded-2xl border border-border p-4"><p role="alert" className="text-sm text-destructive">{loadError}</p></section>;

  const total = headcount(guests);
  return (
    <section aria-labelledby="guest-list-heading" className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="guest-list-heading" className="text-lg font-extrabold">Who's coming?</h2>
          <p className="text-sm text-muted-foreground">Add your guests and send them one link. They join with just their name.</p>
        </div>
        <p aria-live="polite" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm font-bold text-secondary-foreground">
          <Users className="size-4" />{total} {total === 1 ? "person" : "people"}
        </p>
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Your name</span>
        <Input className="h-12" maxLength={GUEST_NAME_MAX} autoComplete="name" value={organizer} placeholder="e.g. Alex" aria-invalid={Boolean(organizerError)}
          onChange={(e) => { setOrganizer(e.target.value); setOrganizerError(null); }} onBlur={() => void saveOrganizer()} onKeyDown={onEnter(() => void saveOrganizer())} />
        {organizerError && <span role="alert" className="mt-1 block text-sm text-destructive">{organizerError}</span>}
      </label>

      {guests.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {guests.map((g) => editing?.id === g.id ? (
            <li key={g.id} className="space-y-2 p-3">
              <Input className="h-12" aria-label="Guest name" maxLength={GUEST_NAME_MAX} value={editing.name} aria-invalid={Boolean(editing.errors.name)} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={onEnter(() => void saveEdit())} />
              {editing.errors.name && <p role="alert" className="text-sm text-destructive">{editing.errors.name}</p>}
              <Input className="h-12" aria-label="Guest phone number (optional)" type="tel" inputMode="tel" placeholder="(555) 123-4567" value={editing.phone} aria-invalid={Boolean(editing.errors.phone)} onChange={(e) => setEditing({ ...editing, phone: formatUsPhone(e.target.value) })} onKeyDown={onEnter(() => void saveEdit())} />
              {editing.errors.phone && <p role="alert" className="text-sm text-destructive">{editing.errors.phone}</p>}
              {editing.errors.list && <p role="alert" className="text-sm text-destructive">{editing.errors.list}</p>}
              <div className="flex gap-2">
                <Button type="button" className="h-11 flex-1" onClick={() => void saveEdit()}><Check className="size-4" />Save</Button>
                <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setEditing(null)}><X className="size-4" />Cancel</Button>
              </div>
            </li>
          ) : (
            <li key={g.id} className="space-y-2 p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{g.name}{g.joined && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">Joined</span>}</p>
                  <p className="text-sm text-muted-foreground">{g.phone ? formatUsPhone(g.phone) : "No number"}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Edit ${g.name}`} onClick={() => setEditing({ id: g.id, name: g.name, phone: g.phone ? formatUsPhone(g.phone) : "", errors: {} })}><Pencil className="size-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Remove ${g.name}`} onClick={() => void removeGuest(g)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <Switch checked={g.covered} onCheckedChange={(v) => void setCovered(g, v)} />
                  <span>Covered by the group</span>
                </label>
                {g.phone && url && (
                  <Button asChild variant="outline" className="h-11 rounded-full">
                    <a href={smsLink(g.phone, body)}><MessageSquare className="size-4" />Text invite</a>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {coveredCount > 0 && <p className="text-sm text-muted-foreground">{coveredCount} covered by the group, so the cost is split between {Math.max(1, total - coveredCount)}.</p>}

      {guests.length < MAX_GUESTS ? (
        <div className="space-y-2 rounded-xl bg-secondary/40 p-3">
          <p className="text-sm font-semibold">Add a guest</p>
          <label className="block">
            <span className="sr-only">Guest name</span>
            <Input className="h-12 bg-background" placeholder="Guest name" maxLength={GUEST_NAME_MAX} value={name} aria-invalid={Boolean(errors.name)} onChange={(e) => { setName(e.target.value); setErrors({}); }} onKeyDown={onEnter(() => void addGuest())} />
          </label>
          {errors.name && <p role="alert" className="text-sm text-destructive">{errors.name}</p>}
          <label className="block">
            <span className="sr-only">Phone number (optional)</span>
            <Input className="h-12 bg-background" type="tel" inputMode="tel" autoComplete="off" placeholder="Phone number (optional)" value={phone} aria-invalid={Boolean(errors.phone)} aria-describedby="guest-phone-note" onChange={(e) => { setPhone(formatUsPhone(e.target.value)); setErrors({}); }} onKeyDown={onEnter(() => void addGuest())} />
          </label>
          {errors.phone && <p role="alert" className="text-sm text-destructive">{errors.phone}</p>}
          <p id="guest-phone-note" className="text-xs text-muted-foreground">{PHONE_NOTE}</p>
          {errors.list && <p role="alert" className="text-sm text-destructive">{errors.list}</p>}
          <Button type="button" variant="outline" className="h-12 w-full bg-background" disabled={busy || !name.trim()} onClick={() => void addGuest()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}Add guest
          </Button>
        </div>
      ) : <p className="text-sm text-muted-foreground">Your list is full at {MAX_GUESTS} guests.</p>}

      <div className="space-y-2">
        <p className="text-sm font-semibold">Share the invite link</p>
        <div className={cn("grid gap-2", canShare ? "grid-cols-2" : "grid-cols-1")}>
          <Button type="button" variant="outline" className="h-12" onClick={() => void copyLink()}><Copy className="size-4" />Copy link</Button>
          {canShare && <Button type="button" variant="outline" className="h-12" onClick={() => void shareLink()}><Share2 className="size-4" />Share</Button>}
        </div>
        {numbers.length > 0 && url && (
          <Button asChild variant="outline" className="h-12 w-full">
            <a href={groupSmsLink(numbers, body, ios)}><MessageSquare className="size-4" />Text everyone with a number ({numbers.length})</a>
          </Button>
        )}
        {url && <Input readOnly aria-label="Invite link" className="h-11 text-sm" value={url} onFocus={(e) => e.currentTarget.select()} />}
        <p className="text-xs text-muted-foreground">Texts open in your own messages app. Tripful never sends anything for you.</p>
      </div>

      {source.kind === "group" && <p className="text-sm text-muted-foreground">Changes show up for everyone the next time their page refreshes.</p>}
      {source.kind === "trip" && groupId && source.planReady && (
        <Button asChild variant="hero" className="h-12 w-full"><Link to="/group/$id" params={{ id: groupId }}>Open the group page</Link></Button>
      )}
      {onSkip && <Button type="button" variant="link" className="h-11 w-full text-sm" onClick={onSkip}>Skip, I'll invite later</Button>}
    </section>
  );
}

/** The organizer's saved pass for a group in this browser, if any. */
export function savedPass(groupId: string | null) {
  const c = groupId ? loadCreds(groupId) : null;
  return c ? { memberId: c.memberId, token: c.token } : undefined;
}
