import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, BedDouble, Check, ExternalLink, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { readListing } from "@/lib/listing-link.functions";
import { fillListingForm, linkDatesWarning, listingSite, lookupMessage, type ListingLookup } from "@/lib/listing-link";
import { buildListing, defaultMaxNightly, isHttpUrl, listingPricePreview, stayCost, staySearchLinks, usd, userStays, type ListingForm, type Stay, type TripState } from "@/lib/trip";

const emptyForm: ListingForm = { url: "", name: "", price: "", priceType: "night", bedrooms: "", beds: "" };
const PRICE_NOTE = "Prices are estimates and may change on the booking site.";

function siteName(url: string | undefined) {
  if (!isHttpUrl(url)) return null;
  return new URL(url!).hostname.replace(/^www\./, "");
}

/** Stays are never invented: external searches plus listings a person added. */
export function StaysSection({ state, nights, readOnly, update, onAdded, voteButton }: {
  state: TripState; nights: number; readOnly?: boolean | undefined;
  update: (fn: (s: TripState) => TripState) => void;
  onAdded?: ((stay: Stay) => void) | undefined;
  voteButton?: ((stay: Stay) => React.ReactNode) | undefined;
}) {
  const { input } = state;
  const listings = userStays(state.suggestions.stays);
  const max = state.maxNightly === undefined ? defaultMaxNightly(input) : state.maxNightly;
  const links = staySearchLinks(input, max);
  const people = Math.max(1, input.people);
  const [adding, setAdding] = useState(false);

  return (
    <section id="stays" tabIndex={-1} className="mx-auto mt-10 max-w-5xl scroll-mt-4 px-4 outline-hidden">
      <h2 className="flex items-center gap-2 text-2xl font-extrabold"><BedDouble className="size-5" />Stays</h2>

      <div className="mt-4 rounded-2xl bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-lg font-bold"><Search className="size-4" />Find stays</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Search real, bookable places for {input.destination} · {input.checkIn} → {input.checkOut} · {people} guest{people === 1 ? "" : "s"}. Tripful doesn't suggest specific properties.
            </p>
          </div>
          <label className="block w-full sm:w-44">
            <span className="text-sm font-medium text-muted-foreground">Max price per night</span>
            <div className="relative mt-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                type="number" min={0} inputMode="numeric" className="pl-7" placeholder="No limit" disabled={readOnly}
                value={max ?? ""}
                onChange={(e) => { const n = Number(e.target.value); update((s) => ({ ...s, maxNightly: e.target.value && n > 0 ? Math.min(100000, Math.round(n)) : null })); }}
              />
            </div>
          </label>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {links.map((l) => (
            <Button key={l.site} asChild variant="outline" className="h-12 rounded-full">
              <a href={l.href} target="_blank" rel="noopener noreferrer">
                Search {l.site}<ExternalLink className="size-4" /><span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">External searches: each opens the other site in a new tab with your destination, dates, guests{max ? ` and ${usd(max)} max per night` : ""} filled in. Results and prices come from that site, not Tripful.</p>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">Your listings</h3>
          <p className="text-sm text-muted-foreground">Found one you like? Add it here to compare{voteButton ? ", vote" : ""} and include it in the cost.</p>
        </div>
        {!readOnly && <AddListing open={adding} onOpenChange={setAdding} nights={nights} trip={input} onAdd={(stay) => { update((s) => ({ ...s, suggestions: { ...s.suggestions, stays: [...s.suggestions.stays, stay] } })); onAdded?.(stay); }} />}
      </div>

      {listings.length ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {listings.map((s) => {
            const on = state.selectedStayId === s.id;
            const total = stayCost(s, nights);
            const site = siteName(s.url);
            return (
              <div key={s.id} className={cn("flex flex-col rounded-2xl border-2 bg-card p-4 shadow-card transition", on ? "border-primary" : "border-transparent")}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <h4 className="text-lg font-bold leading-tight break-words">{s.name}</h4>
                    <p className="text-sm text-muted-foreground">{s.bedrooms ?? 0} bedroom{s.bedrooms === 1 ? "" : "s"} · {s.beds ?? 0} bed{s.beds === 1 ? "" : "s"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-bold">{s.totalPrice ? usd(s.totalPrice) : usd(s.nightlyPrice)}</div>
                    <div className="text-xs text-muted-foreground">{s.totalPrice ? "total est." : "/night est."}</div>
                  </div>
                </div>
                <p className="mt-2 flex-1 text-sm text-muted-foreground">
                  ≈ {usd(total)} for {nights} night{nights === 1 ? "" : "s"} · {usd(total / people)} per person
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Added by your group · price as entered</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {readOnly ? (
                    on && <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-2 text-sm font-semibold text-secondary-foreground"><Check className="size-4" />Chosen stay</span>
                  ) : (
                    <Button onClick={() => update((st) => ({ ...st, selectedStayId: on ? null : s.id }))} variant={on ? "default" : "outline"} aria-pressed={on} className="flex-1 rounded-full">
                      {on ? <><Check className="size-4" />In the trip cost</> : "Use for trip cost"}
                    </Button>
                  )}
                  {site && (
                    <Button asChild variant="ghost" className="rounded-full">
                      <a href={s.url} target="_blank" rel="noopener noreferrer">View on {site}<ExternalLink className="size-4" /></a>
                    </Button>
                  )}
                  {!readOnly && (
                    <Button variant="ghost" size="icon" className="rounded-full" aria-label={`Remove ${s.name}`} onClick={() => update((st) => ({ ...st, selectedStayId: st.selectedStayId === s.id ? null : st.selectedStayId, suggestions: { ...st.suggestions, stays: st.suggestions.stays.filter((x) => x.id !== s.id) } }))}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
                {voteButton && <div className="mt-2">{voteButton(s)}</div>}
              </div>
            );
          })}
        </div>
      ) : readOnly ? (
        <p className="mt-3 rounded-2xl border-2 border-dashed border-border p-4 text-sm text-muted-foreground">
          No listings yet. The organizer hasn't added any.
        </p>
      ) : (
        <ol aria-label="How to add a place to stay" className="mt-3 grid list-none gap-4 rounded-2xl border-2 border-dashed border-border p-4">
          {[
            {
              title: "Search for a place",
              body: (
                <div className="mt-2 flex flex-wrap gap-2">
                  {links.map((l) => (
                    <Button key={l.site} asChild variant="outline" className="min-h-11 rounded-full">
                      <a href={l.href} target="_blank" rel="noopener noreferrer">
                        Search {l.site}<ExternalLink className="size-4" /><span className="sr-only">(opens in a new tab)</span>
                      </a>
                    </Button>
                  ))}
                </div>
              ),
            },
            { title: "Copy the link", body: <p className="mt-1 text-sm text-muted-foreground">Open a place you like and use the share button to copy its link.</p> },
            {
              title: "Paste it here",
              body: <Button type="button" className="mt-2 min-h-11 rounded-full" onClick={() => setAdding(true)}><Plus className="size-4" />Paste a listing link</Button>,
            },
          ].map((step, i) => (
            <li key={step.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
              <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              <div className="min-w-0">
                <p className="font-semibold leading-7"><span className="sr-only">Step {i + 1}: </span>{step.title}</p>
                {step.body}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-sm text-muted-foreground">{PRICE_NOTE}</p>
    </section>
  );
}

type Lookup = { state: "idle" } | { state: "reading" } | { state: "done"; ok: boolean; message: string };

function AddListing({ open, onOpenChange: setOpen, nights, trip, onAdd }: { open: boolean; onOpenChange: (open: boolean) => void; nights: number; trip: Pick<TripState["input"], "checkIn" | "checkOut" | "people">; onAdd: (s: Stay) => void }) {
  const [f, setF] = useState<ListingForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });
  // Fields the link filled in and the user hasn't touched since.
  const [filled, setFilled] = useState<(keyof ListingForm)[]>([]);
  const read = useServerFn(readListing);
  const latest = useRef(f);
  latest.current = f;
  const run = useRef(0);
  const set = <K extends keyof ListingForm>(k: K, v: ListingForm[K]) => { setF((x) => ({ ...x, [k]: v })); setFilled((xs) => xs.filter((x) => x !== k)); };
  // A new link starts clean: whatever the previous link filled in (and the user left alone) is cleared, typed values stay.
  const changeUrl = (value: string) => {
    setF((x) => ({ ...x, url: value, name: filled.includes("name") ? "" : x.name, price: filled.includes("price") ? "" : x.price, bedrooms: filled.includes("bedrooms") ? "" : x.bedrooms, beds: filled.includes("beds") ? "" : x.beds }));
    setFilled([]);
  };
  const reset = () => { run.current += 1; setF(emptyForm); setError(null); setLookup({ state: "idle" }); setFilled([]); };

  // A supported link is read once, shortly after it is pasted. Anything else leaves the form as it is.
  const url = f.url.trim();
  const site = listingSite(url);
  useEffect(() => {
    const mine = ++run.current;
    if (!open || !site) { setLookup({ state: "idle" }); return; }
    const timer = window.setTimeout(async () => {
      setLookup({ state: "reading" });
      let result: ListingLookup;
      try { result = await read({ data: { url } }); } catch { result = { status: "failed" }; }
      if (mine !== run.current) return;
      const next = result.status === "ok" ? fillListingForm(latest.current, result.facts) : { form: latest.current, filled: [] };
      if (next.filled.length) { setF(next.form); setFilled((xs) => [...new Set([...xs, ...next.filled])]); }
      setLookup({ state: "done", ok: result.status === "ok" && next.filled.length > 0, message: lookupMessage(result, site, next.filled, next.form) });
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, open]);

  const datesWarning = site ? linkDatesWarning(url, trip) : null;
  const requiredMissing = (field: "price" | "bedrooms" | "beds") => lookup.state === "done" && !f[field].trim();
  const pricePreview = listingPricePreview(f, nights, trip.people);
  const mark = (k: keyof ListingForm) => filled.includes(k) && (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground"><Check className="size-3" aria-hidden="true" />Filled from link</span>
  );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = buildListing(f, nights, `u${crypto.randomUUID()}`);
    if (!r.ok) { setError(r.error); return; }
    onAdd(r.stay);
    reset(); setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setError(null); }}>
      <Button type="button" className="rounded-full" onClick={() => setOpen(true)}><Plus className="size-4" />Add a listing</Button>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a listing</DialogTitle>
          <DialogDescription>Paste an Airbnb, Vrbo or Booking.com link and we'll fill in what we can find. Check every detail against the listing page.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3" noValidate>
          <label className="block"><span className="text-sm font-medium">Listing link</span>
            <Input className="mt-1 h-11" type="url" inputMode="url" placeholder="https://www.airbnb.com/rooms/…" value={f.url} onChange={(e) => changeUrl(e.target.value)} autoFocus />
          </label>
          <div aria-live="polite" className="empty:hidden">
            {lookup.state === "reading" && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Reading link…</p>}
            {lookup.state === "done" && (
              <p className={cn("flex items-start gap-1.5 rounded-lg px-3 py-2 text-sm", lookup.ok ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground")}>
                {lookup.ok && <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}{lookup.message}
              </p>
            )}
          </div>
          {datesWarning && <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{datesWarning}</p>}
          <label className="block"><span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium">Listing name{mark("name")}</span>
            <Input className="mt-1 h-11" maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <label className="block"><span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium">Price (USD)<span className="text-destructive" aria-hidden="true">*</span><span className="sr-only">required</span>{mark("price")}</span>
              <Input required aria-invalid={requiredMissing("price")} aria-describedby="listing-price-help" className={cn("mt-1 h-11", requiredMissing("price") && "border-destructive")} type="number" min={0} inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} />
            </label>
            <div role="radiogroup" aria-label="Price is" className="flex rounded-full border border-border p-1">
              {([["night", "Per night"], ["total", "Total stay"]] as const).map(([k, lbl]) => (
                <button key={k} type="button" role="radio" aria-checked={f.priceType === k} onClick={() => setF((x) => ({ ...x, priceType: k }))} className={cn("min-h-9 rounded-full px-3 py-1.5 text-sm font-medium", f.priceType === k ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{lbl}</button>
              ))}
            </div>
          </div>
          {requiredMissing("price") && <p className="text-xs font-medium text-destructive">Enter the price from the listing page.</p>}
          <p id="listing-price-help" className="text-xs text-muted-foreground">Use the price shown for your dates. Prices change, so check it on the listing page.</p>
          {pricePreview && <p aria-live="polite" className="text-sm font-semibold text-primary">{pricePreview}</p>}
          <div className="grid grid-cols-2 items-start gap-2">
            <label className="block"><span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium">Bedrooms<span className="text-destructive" aria-hidden="true">*</span><span className="sr-only">required</span>{mark("bedrooms")}</span>
              <Input required aria-invalid={requiredMissing("bedrooms")} aria-describedby={requiredMissing("bedrooms") ? "listing-bedrooms-required" : undefined} className={cn("mt-1 h-11", requiredMissing("bedrooms") && "border-destructive")} type="number" min={0} inputMode="numeric" value={f.bedrooms} onChange={(e) => set("bedrooms", e.target.value)} />
              {requiredMissing("bedrooms") && <span id="listing-bedrooms-required" className="mt-1 block text-xs font-medium text-destructive">Enter the bedroom count (0 for a studio).</span>}
            </label>
            <label className="block"><span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium">Beds<span className="text-destructive" aria-hidden="true">*</span><span className="sr-only">required</span>{mark("beds")}</span>
              <Input required aria-invalid={requiredMissing("beds")} aria-describedby={requiredMissing("beds") ? "listing-beds-required" : undefined} className={cn("mt-1 h-11", requiredMissing("beds") && "border-destructive")} type="number" min={1} inputMode="numeric" value={f.beds} onChange={(e) => set("beds", e.target.value)} />
              {requiredMissing("beds") && <span id="listing-beds-required" className="mt-1 block text-xs font-medium text-destructive">Enter the bed count.</span>}
            </label>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <p className="text-xs text-muted-foreground">{PRICE_NOTE}</p>
          <Button type="submit" className="h-11 rounded-full">Save listing</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
