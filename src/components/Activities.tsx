import { useId, useState } from "react";
import {
  Check, Clock, ExternalLink, Landmark, Loader2, Map as MapIcon, Music, Pencil, Plus, Search, ShoppingBag, Sparkles, Star, ThumbsUp, Ticket, Trash2, Trees,
  Trophy, Utensils, Waves, Wine, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SlotPicker } from "@/components/Itinerary";
import { cn } from "@/lib/utils";
import {
  PRICE_NOTE, activityTag, bookingLink, durationLabel, emptyActivityForm, money, priceLabel, readActivityForm, whyLine,
  type ActivityDetails, type ActivityForm, type ActivityFormErrors,
} from "@/lib/activities";
import type { Activity, TripState } from "@/lib/trip";

const icons: [RegExp, LucideIcon][] = [
  [/(food|restaurant|dining|bbq|brunch|chef|cafe|eat|culinary)/, Utensils],
  [/(bar|drink|brew|wine|cocktail|nightlife|club|pub)/, Wine],
  [/(music|concert|show|comedy|theat|festival|event)/, Music],
  [/(water|boat|beach|kayak|lake|river|sail|surf|swim)/, Waves],
  [/(outdoor|nature|hike|park|adventure|bike|trail)/, Trees],
  [/(sport|game|golf|match|competition)/, Trophy],
  [/(art|museum|culture|history|sight|landmark)/, Landmark],
  [/(shop|market)/, ShoppingBag],
  [/(tour|explor)/, MapIcon],
  [/(spa|wellness|relax|class)/, Sparkles],
];
function iconFor(a: Activity): LucideIcon {
  if (a.source === "user" || a.source === "group") return Star;
  const text = `${a.category} ${a.interest ?? ""} ${a.name}`.toLowerCase();
  return icons.find(([re]) => re.test(text))?.[1] ?? Ticket;
}

/** The thumbs-up on a card. Outside a group there is nobody to vote yet, so it explains that instead. */
export type Like = { count: number; mine: boolean; closed: boolean; toggle: (on: boolean) => void | Promise<void> };

function LikeButton({ like, name }: { like: Like | undefined; name: string }) {
  const [busy, setBusy] = useState(false);
  const count = like?.count ?? 0;
  const mine = like?.mine ?? false;
  return (
    <Button
      type="button" variant={mine ? "secondary" : "outline"} className="min-h-11 rounded-full px-4" aria-pressed={mine} disabled={busy || !!like?.closed}
      aria-label={`${mine ? "Remove your thumbs up for" : "Thumbs up"} ${name}. ${count} ${count === 1 ? "vote" : "votes"}`}
      onClick={async () => {
        if (!like) return void toast.message("Invite your group to start voting", { description: "Thumbs-up counts show up once friends join from your invite link." });
        setBusy(true);
        try { await like.toggle(!mine); } finally { setBusy(false); }
      }}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ThumbsUp className={cn("size-4", mine && "fill-current")} aria-hidden="true" />}
      <span aria-hidden="true" className="tabular-nums">{count}</span>
    </Button>
  );
}

export function ActivityCard({
  a, state, viewer, grab = false, place, ticked, like, showLike, onPlace, onUntick, more, onEdit, onRemove, extra,
}: {
  a: Activity; state: TripState; viewer: { guest: boolean; mine: boolean };
  /** Desktop only: the whole card can be dragged onto the itinerary. */
  grab?: boolean; place: string | null; ticked: boolean;
  like?: Like | undefined; showLike: boolean;
  onPlace: (key: string) => void; onUntick: () => void;
  more?: { run: () => void; loading: boolean; disabled: boolean } | undefined;
  onEdit?: (() => void) | undefined; onRemove?: (() => void) | undefined; extra?: React.ReactNode;
}) {
  const people = Math.max(1, Math.floor(state.input.people || 1));
  const link = bookingLink(a, state.input);
  const why = whyLine(a, state.input);
  const length = durationLabel(a.durationHours);
  const Icon = iconFor(a);
  const added = a.source === "user" || a.source === "group";
  const details = added ? a.notes || a.description : a.description;
  return (
    <article aria-label={a.name} className={cn("flex h-full flex-col rounded-2xl border-2 bg-card p-4 shadow-card transition", grab && "cursor-grab active:cursor-grabbing", place || ticked ? "border-accent" : "border-transparent hover:border-border")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
        <div aria-hidden="true" className={cn("grid size-14 place-items-center rounded-2xl", added ? "bg-accent text-accent-foreground" : "bg-secondary text-primary")}><Icon className="size-7" /></div>
        <div className="min-w-0">
          <h4 className="font-semibold leading-snug break-words">{a.name}</h4>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-bold">{priceLabel(a, people)}</span>
            {!a.costUnknown && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Estimate</span>}
            {length && <span className="inline-flex items-center gap-1 text-muted-foreground"><Clock className="size-3.5" aria-hidden="true" />{length}</span>}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium">
        <span className={cn("rounded-full px-2 py-0.5 font-semibold", added ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground")}>{activityTag(a, viewer)}</span>
        {a.provider && link.kind === "book" && <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Provider: {a.provider}</span>}
        {a.bookingRequired && <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-destructive"><Ticket className="size-3" aria-hidden="true" />Booking required</span>}
      </div>
      {why && <p className="mt-2 text-sm"><span className="font-semibold text-primary">Why this pick: </span>{why}</p>}
      {details && <p className="mt-2 text-sm text-muted-foreground break-words">{details}</p>}
      <div className="flex-1" />
      {!a.costUnknown && <p className="mt-3 text-xs text-muted-foreground">{PRICE_NOTE}</p>}
      <div className="mt-2 grid gap-2" onPointerDown={(e) => e.stopPropagation()}>
        <Button asChild variant={link.kind === "book" ? "default" : "outline"} className="min-h-11 w-full rounded-full">
          <a href={link.href} target="_blank" rel="noopener noreferrer">
            {link.kind === "book" ? <ExternalLink className="size-4" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
            {link.label}<span className="sr-only"> for {a.name} (opens in a new tab)</span>
          </a>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 [&_button]:w-full"><SlotPicker state={state} onPick={onPlace} tap {...(place ? { label: place, variant: "default" as const } : {})} /></div>
          {showLike && <LikeButton like={like} name={a.name} />}
        </div>
        {(ticked || more || onEdit || onRemove || extra) && (
          <div className="flex flex-wrap items-center gap-1 [&_button]:min-h-11">
            {ticked && <Button size="sm" variant="ghost" className="rounded-full" onClick={onUntick}><Check className="size-4" />In budget · remove</Button>}
            {more && (
              <Button size="sm" variant="ghost" className="rounded-full" onClick={more.run} disabled={more.disabled}>
                {more.loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}More like this
              </Button>
            )}
            {onEdit && <Button size="sm" variant="ghost" className="rounded-full" onClick={onEdit} aria-label={`Edit ${a.name}`}><Pencil className="size-4" />Edit</Button>}
            {onRemove && <Button size="sm" variant="ghost" className="rounded-full" onClick={onRemove} aria-label={`Remove ${a.name} from the trip`}><Trash2 className="size-4" />Delete</Button>}
            {extra}
          </div>
        )}
      </div>
    </article>
  );
}

export function AddActivityCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick}
      className="flex min-h-36 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-border bg-card/40 p-4 text-center transition hover:border-primary hover:bg-card focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring"
    >
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-secondary text-primary"><Plus className="size-5" /></span>
      <span className="font-semibold">Add your own activity</span>
      <span className="text-sm text-muted-foreground">Found something yourself? Add it so the group can vote.</span>
    </button>
  );
}

/** One form for the trip owner's own activities and for ideas added inside a group. */
export function ActivityFormDialog({ open, onOpenChange, initial, people, shared, onSubmit }: {
  open: boolean; onOpenChange: (o: boolean) => void; initial: ActivityForm | null; people: number;
  /** True inside a group, where everyone sees the activity straight away. */
  shared: boolean;
  onSubmit: (d: ActivityDetails) => void | Promise<void>;
}) {
  const [f, setF] = useState<ActivityForm>(initial ?? emptyActivityForm);
  const [errors, setErrors] = useState<ActivityFormErrors>({});
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const set = <K extends keyof ActivityForm>(k: K, v: ActivityForm[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => { const { [k as keyof ActivityFormErrors]: _gone, ...rest } = e; return rest; });
  };
  const err = (k: keyof ActivityFormErrors) => errors[k] && <span id={`${uid}-${k}`} role="alert" className="-mt-2 block text-sm text-destructive">{errors[k]}</span>;
  const aria = (k: keyof ActivityFormErrors) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${uid}-${k}` } : {});
  const n = Math.max(1, Math.floor(people || 1));
  const price = Number(f.price);
  const split = f.priceType === "total" && f.price.trim() && Number.isFinite(price) && price >= 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit activity" : "Add your own activity"}</DialogTitle>
          <DialogDescription>{shared ? "Everyone on the trip sees it and can vote on it." : "It's saved to your trip, and your group can vote on it once you invite them."}</DialogDescription>
        </DialogHeader>
        <form
          noValidate className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const res = readActivityForm(f, n);
            if (!res.ok) return setErrors(res.errors);
            setBusy(true);
            try {
              await onSubmit(res.details);
              onOpenChange(false);
            } catch (er) {
              toast.error(er instanceof Error ? er.message : "Couldn't save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block"><span className="text-sm font-medium">Activity name</span>
            <Input className="mt-1 h-11" maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Hibachi dinner" autoFocus {...aria("name")} />
          </label>
          {err("name")}
          <label className="block"><span className="text-sm font-medium">Link <span className="font-normal text-muted-foreground">(optional)</span></span>
            <Input className="mt-1 h-11" type="url" inputMode="url" maxLength={500} value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://…" {...aria("link")} />
          </label>
          {err("link")}
          <div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <label className="block"><span className="text-sm font-medium">Price (USD)</span>
                <Input className="mt-1 h-11" type="number" min={0} step="any" inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="0 if free" {...aria("price")} />
              </label>
              <div role="radiogroup" aria-label="Price is" className="flex rounded-full border border-border p-1">
                {([["person", "Per person"], ["total", "Group total"]] as const).map(([k, lbl]) => (
                  <button key={k} type="button" role="radio" aria-checked={f.priceType === k} onClick={() => set("priceType", k)} className={cn("min-h-9 rounded-full px-3 py-1.5 text-sm font-medium", f.priceType === k ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{lbl}</button>
                ))}
              </div>
            </div>
            {errors.price && <span className="mt-3 block" />}{err("price")}
            {split && <p className="mt-1 text-sm text-muted-foreground">Split between {n} {n === 1 ? "person" : "people"}: {money(price / n)} each.</p>}
          </div>
          <label className="block"><span className="text-sm font-medium">How long, in hours <span className="font-normal text-muted-foreground">(optional)</span></span>
            <Input className="mt-1 h-11" type="number" min={0} step="any" inputMode="decimal" value={f.duration} onChange={(e) => set("duration", e.target.value)} placeholder="e.g. 1.5" {...aria("duration")} />
          </label>
          {err("duration")}
          <label className="block"><span className="text-sm font-medium">Notes <span className="font-normal text-muted-foreground">(optional)</span></span>
            <Textarea className="mt-1" maxLength={500} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="e.g. needs a reservation for 8, best on Saturday night" {...aria("notes")} />
          </label>
          {err("notes")}
          <p className="text-xs text-muted-foreground">The price is shown as an estimate. {PRICE_NOTE}</p>
          <Button type="submit" variant="hero" className="min-h-11" disabled={busy}>{busy ? "Saving…" : initial ? "Save changes" : "Add activity"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
