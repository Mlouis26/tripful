import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TripPlanner } from "@/components/TripPlanner";
import { generateTrip } from "@/lib/trip.functions";
import { defaultExtras, type TripInput, type TripState } from "@/lib/trip";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Bach Trip Planner — plan the bachelor trip in minutes" },
      { name: "description", content: "Tell us the vibe. Get AI-picked stays, activities and a live per-person cost split for the bachelor trip." },
      { property: "og:title", content: "Bach Trip Planner" },
      { property: "og:description", content: "AI-picked stays, activities and a live per-person cost split for the bachelor trip." },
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
  const [form, setForm] = useState(() => {
    const a = new Date(Date.now() + 30 * 86400000);
    const b = new Date(a.getTime() + 3 * 86400000);
    return { destination: "Austin, TX", checkIn: iso(a), checkOut: iso(b), people: "8", vibe: "", budget: "" };
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    const input: TripInput = {
      destination: form.destination.trim() || "Austin, TX",
      checkIn: form.checkIn,
      checkOut: form.checkOut,
      people: Math.max(1, Math.floor(Number(form.people) || 1)),
      vibe: form.vibe.trim(),
      budget: form.budget ? Number(form.budget) : null,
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

  if (trip) return <main className="min-h-screen"><TripPlanner initial={trip} onReset={() => setTrip(null)} /></main>;

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-xl px-4 py-10 sm:py-16">
        <p className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs font-semibold uppercase tracking-widest text-secondary-foreground">
          <Sparkles className="size-3.5 text-primary" />AI trip planner
        </p>
        <h1 className="mt-4 text-5xl font-extrabold leading-[0.95] sm:text-6xl">
          Send him off <span className="text-sunset">right.</span>
        </h1>
        <p className="mt-3 text-lg text-muted-foreground">Tell us the vibe — get stays, activities and what everyone owes.</p>

        <form onSubmit={submit} className="mt-8 space-y-4 rounded-3xl bg-card p-5 shadow-card sm:p-6">
          <Field label="Destination">
            <Input value={form.destination} onChange={set("destination")} required maxLength={120} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check-in"><Input type="date" value={form.checkIn} onChange={set("checkIn")} required /></Field>
            <Field label="Check-out"><Input type="date" value={form.checkOut} onChange={set("checkOut")} required /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="People"><Input type="number" min={1} max={60} value={form.people} onChange={set("people")} required /></Field>
            <Field label="Budget / person (optional)">
              <Input type="number" min={0} placeholder="$" value={form.budget} onChange={set("budget")} />
            </Field>
          </div>
          <Field label="The vibe">
            <Textarea rows={3} maxLength={500} placeholder="chill, BBQ, live music, some nightlife" value={form.vibe} onChange={set("vibe")} />
          </Field>
          {error && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" variant="hero" size="lg" className="h-12 w-full text-base" disabled={loading}>
            {loading ? <><Loader2 className="size-5 animate-spin" />Planning your trip…</> : <>Plan the trip <Sparkles className="size-5" /></>}
          </Button>
          {loading && <p className="text-center text-xs text-muted-foreground">This usually takes 20–40 seconds.</p>}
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
