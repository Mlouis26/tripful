import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildSetPlan, emptySetPlanForm, setPlanTime, setPlanTimeErrors, setPlanToForm, usd, type SetPlan, type SetPlanForm } from "@/lib/trip";

const TIME_VALUE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function timeOptionLabel(time: string) {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3, 5)} ${hour < 12 ? "AM" : "PM"}`;
}

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} hr${hours === 1 ? "" : "s"}` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

function endOptionLabel(start: string, end: string) {
  const duration = (minutes(end) - minutes(start) + 1440) % 1440;
  const detail = duration === 0 ? "same time" : `${minutes(end) < minutes(start) ? "next day, " : ""}${durationLabel(duration)}`;
  return `${timeOptionLabel(end)} (${detail})`;
}

/** Keep a non-quarter-hour value from an older saved plan available without inventing a replacement. */
function timeOptions(value: string, start?: string) {
  let options = TIME_OPTIONS;
  for (const time of [start, value]) {
    if (time && TIME_VALUE.test(time) && !options.includes(time)) options = [...options, time].sort();
  }
  if (start && TIME_VALUE.test(start)) {
    const index = options.indexOf(start);
    if (index >= 0) options = [...options.slice(index + 1), ...options.slice(0, index + 1)];
  }
  return options;
}

export function timeSelectInitialOption(value: string, start: string | undefined, options: string[]) {
  if (value && options.includes(value)) return value;
  if (start && TIME_VALUE.test(start)) return options[0] ?? "";
  return options.includes("12:00") ? "12:00" : options[0] ?? "";
}

/** 15-minute time dropdown, shared with the flight form. */
export function TimeSelect({ id, label, value, start, disabled = false, error, onChange }: {
  id: string; label: string; value: string; start?: string | undefined; disabled?: boolean | undefined; error?: string | undefined; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const items = useRef<Record<string, HTMLDivElement | null>>({});
  const options = useMemo(() => timeOptions(value, start), [value, start]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const targetValue = timeSelectInitialOption(value, start, options);
      const target = items.current[targetValue] ?? items.current[options[0] ?? ""];
      if (!value && start && TIME_VALUE.test(start)) {
        const viewport = target?.closest("[data-radix-select-viewport]");
        if (viewport) viewport.scrollTop = 0;
        else target?.scrollIntoView({ block: "start" });
        target?.focus({ preventScroll: true });
      } else {
        target?.scrollIntoView({ block: "center" });
        if (!value) target?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open, value, options]);
  return (
    <div>
      <Select value={value} open={open} onOpenChange={setOpen} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} aria-label={label} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className="mt-1 h-11 min-h-11 bg-background text-base md:text-sm">
          <SelectValue placeholder="Select time">{value ? timeOptionLabel(value) : undefined}</SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-72 [&_[data-radix-select-viewport]]:h-auto">
          {options.map((time) => (
            <SelectItem
              key={time}
              value={time}
              ref={(node) => { items.current[time] = node; }}
              className="min-h-11 py-2.5"
            >
              {start ? endOptionLabel(start, time) : timeOptionLabel(time)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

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
  const [errors, setErrors] = useState<{ start?: string; end?: string; form?: string }>({});
  const set = <K extends keyof SetPlanForm>(k: K, v: SetPlanForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const clearErrors = (...keys: ("start" | "end" | "form")[]) => setErrors((current) => {
    const next = { ...current };
    keys.forEach((key) => { delete next[key]; });
    return next;
  });
  const save = () => {
    const timeErrors = setPlanTimeErrors(f);
    const r = buildSetPlan(f, days, initial?.id ?? `sp${crypto.randomUUID()}`);
    if (!r.ok) {
      const isTimeError = r.error === timeErrors.start || r.error === timeErrors.end;
      setErrors({ ...timeErrors, ...(!isTimeError ? { form: r.error } : {}) });
      return;
    }
    onSave(r.plan);
  };
  const outside = !!f.day && !days.includes(f.day);
  const overnight = TIME_VALUE.test(f.start) && TIME_VALUE.test(f.end) && f.end < f.start;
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
        <div>
          <span className="text-sm font-medium">Starts</span>
          <TimeSelect id="set-plan-start" label="Starts" value={f.start} error={errors.start} onChange={(v) => { set("start", v); clearErrors("start", "end"); }} />
        </div>
        <div>
          <span className="text-sm font-medium">Ends</span>
          <TimeSelect id="set-plan-end" label="Ends" value={f.end} start={f.start} disabled={!TIME_VALUE.test(f.start)} error={errors.end} onChange={(v) => { set("end", v); clearErrors("end"); }} />
        </div>
        {overnight && <p className="col-span-2 text-sm text-muted-foreground">Ends the next day</p>}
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
      {errors.form && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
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
