import { useState } from "react";
import { AlertTriangle, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildSetPlan, emptySetPlanForm, setPlanTime, setPlanToForm, usd, type SetPlan, type SetPlanForm } from "@/lib/trip";

export const planDayLabel = (iso: string) => {
  const d = new Date(iso + "T12:00:00Z");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};

/** One line describing when and where a set plan is. */
export function planSummary(p: SetPlan, days: string[]) {
  const i = days.indexOf(p.day);
  return [i >= 0 ? `Day ${i + 1} · ${planDayLabel(p.day)}` : planDayLabel(p.day), setPlanTime(p), p.place, p.costPerPerson != null ? `${usd(p.costPerPerson)}/pp` : null].filter(Boolean).join(" · ");
}

const OUTSIDE = "Outside your trip dates. Change its day, or change the trip dates back.";

/** Add/edit fields. Not a <form>, so it can sit inside the planning form without submitting it. */
function PlanForm({ initial, days, onSave, onCancel, onRemove }: {
  initial: SetPlan | null; days: string[]; onSave: (p: SetPlan) => void; onCancel: () => void; onRemove?: (() => void) | undefined;
}) {
  const [f, setF] = useState<SetPlanForm>(() => (initial ? setPlanToForm(initial) : emptySetPlanForm(days.length === 1 ? days[0] : "")));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof SetPlanForm>(k: K, v: SetPlanForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    const r = buildSetPlan(f, days, initial?.id ?? `sp${crypto.randomUUID()}`);
    if (!r.ok) { setError(r.error); return; }
    onSave(r.plan);
  };
  const outside = !!f.day && !days.includes(f.day);
  return (
    <div
      className="grid gap-3"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); save(); } }}
    >
      <label className="block"><span className="text-sm font-medium">What is it?</span>
        <Input className="mt-1 h-11" maxLength={120} placeholder="e.g. music festival, dinner booking" value={f.name} onChange={(e) => set("name", e.target.value)} />
      </label>
      <label className="block"><span className="text-sm font-medium">Day</span>
        <select className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm" value={f.day} onChange={(e) => set("day", e.target.value)}>
          {!f.day && <option value="">Choose a day</option>}
          {outside && <option value={f.day}>Outside your trip · {planDayLabel(f.day)}</option>}
          {days.map((d, i) => <option key={d} value={d}>Day {i + 1} · {planDayLabel(d)}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className="text-sm font-medium">Starts</span>
          <Input className="mt-1 h-11" type="time" value={f.start} onChange={(e) => set("start", e.target.value)} />
        </label>
        <label className="block"><span className="text-sm font-medium">Ends</span>
          <Input className="mt-1 h-11" type="time" value={f.end} onChange={(e) => set("end", e.target.value)} />
        </label>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span id="ends-next-day">Ends after midnight <span className="text-muted-foreground">(the next day)</span></span>
        <Switch checked={f.endsNextDay} onCheckedChange={(v) => set("endsNextDay", v)} aria-labelledby="ends-next-day" />
      </div>
      <label className="block"><span className="text-sm font-medium">Where <span className="font-normal text-muted-foreground">(optional)</span></span>
        <Input className="mt-1 h-11" maxLength={120} placeholder="Venue or neighborhood" value={f.place} onChange={(e) => set("place", e.target.value)} />
      </label>
      <label className="block"><span className="text-sm font-medium">Cost per person <span className="font-normal text-muted-foreground">(optional)</span></span>
        <div className="relative mt-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
          <Input className="h-11 pl-7" type="number" min={0} inputMode="decimal" value={f.cost} onChange={(e) => set("cost", e.target.value)} />
        </div>
      </label>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 flex-1 rounded-full" onClick={save}>Save plan</Button>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onCancel}>Cancel</Button>
        {onRemove && <Button type="button" variant="ghost" className="h-11 rounded-full text-destructive" onClick={onRemove}><Trash2 className="size-4" />Remove</Button>}
      </div>
    </div>
  );
}

/** Step 2 of the planning form: "Already have plans?" */
export function SetPlansEditor({ plans, days, onChange, onEditingChange }: {
  plans: SetPlan[]; days: string[]; onChange: (plans: SetPlan[]) => void;
  /** True while an unsaved plan is open, so the form can ask the user to finish it first. */
  onEditingChange?: (open: boolean) => void;
}) {
  const [editing, setEditingRaw] = useState<string | null>(null); // plan id or "new"
  const setEditing = (v: string | null) => { setEditingRaw(v); onEditingChange?.(v !== null); };
  return (
    <section aria-labelledby="set-plans-title" className="space-y-3 rounded-2xl bg-muted/50 p-3">
      <div>
        <h3 id="set-plans-title" className="flex items-center gap-1.5 text-sm font-semibold"><Lock className="size-4" />Already have plans?</h3>
        <p className="mt-1 text-sm text-muted-foreground">Add anything that's set, like a festival or a dinner booking. We'll plan the rest around it.</p>
      </div>
      {plans.length > 0 && (
        <ul className="space-y-2">
          {plans.map((p) => (
            <li key={p.id} className="rounded-xl border-2 border-primary/40 bg-card p-3">
              {editing === p.id ? (
                <PlanForm initial={p} days={days} onCancel={() => setEditing(null)} onSave={(next) => { onChange(plans.map((x) => (x.id === p.id ? next : x))); setEditing(null); }} />
              ) : (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{p.name}</p>
                    <p className="text-sm text-muted-foreground">{planSummary(p, days)}</p>
                    {!days.includes(p.day) && <p role="alert" className="mt-1 flex items-start gap-1 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{OUTSIDE}</p>}
                  </div>
                  <div className="flex shrink-0">
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Edit ${p.name}`} disabled={editing !== null} onClick={() => setEditing(p.id)}><Pencil className="size-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Remove ${p.name}`} disabled={editing !== null} onClick={() => onChange(plans.filter((x) => x.id !== p.id))}><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing === "new" ? (
        <div className="rounded-xl border-2 border-dashed border-border bg-card p-3">
          <PlanForm initial={null} days={days} onCancel={() => setEditing(null)} onSave={(next) => { onChange([...plans, next]); setEditing(null); }} />
        </div>
      ) : (
        editing === null && plans.length < 20 && (
          <Button type="button" variant="outline" className="h-11 rounded-full" onClick={() => setEditing("new")}>
            <Plus className="size-4" />{plans.length ? "Add another plan" : "Add a plan"}
          </Button>
        )
      )}
    </section>
  );
}

/** Add or edit a set plan from the itinerary. */
export function SetPlanDialog({ target, days, onSave, onRemove, onClose }: {
  target: SetPlan | "new" | null; days: string[]; onSave: (p: SetPlan) => void; onRemove: (id: string) => void; onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{target === "new" ? "Add a set plan" : "Edit plan"}</DialogTitle>
          <DialogDescription>It stays locked on the itinerary and the rest is planned around it.</DialogDescription>
        </DialogHeader>
        {target !== null && (
          <PlanForm
            key={target === "new" ? "new" : target.id}
            initial={target === "new" ? null : target}
            days={days}
            onSave={onSave}
            onCancel={onClose}
            onRemove={target === "new" ? undefined : () => onRemove(target.id)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
