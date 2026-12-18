import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { planningChecklist, type ChecklistItem } from "@/lib/onboarding";
import type { TripState } from "@/lib/trip";

/** "Next steps" for first-time planners. Completion comes from the trip, never from ticking boxes. */
export function PlanningProgress({ state, invited, onGo, onGuide }: {
  state: TripState; invited: boolean; onGo: (item: ChecklistItem) => void; onGuide: () => void;
}) {
  const { items, done, total, nextId } = planningChecklist(state, invited);
  return (
    <section aria-labelledby="planning-progress-title" className="mx-auto mt-6 max-w-5xl px-4">
      <div className="rounded-2xl bg-card p-4 shadow-card sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="planning-progress-title" className="text-lg font-bold">Planning progress</h2>
          <p className="shrink-0 text-sm font-semibold text-muted-foreground">{done} of {total} done</p>
        </div>
        <div
          role="progressbar" aria-labelledby="planning-progress-title" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} done`}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <ul className="mt-3 space-y-1.5">
          {items.map((item) => {
            const next = item.id === nextId;
            return (
              <li
                key={item.id}
                className={cn(
                  "grid min-h-11 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]",
                  next && "border-2 border-primary bg-secondary text-secondary-foreground",
                )}
              >
                {item.done ? (
                  <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check aria-hidden="true" className="size-4" /></span>
                ) : (
                  <Circle aria-hidden="true" className={cn("size-6", next ? "text-primary" : "text-muted-foreground")} />
                )}
                <div className="min-w-0">
                  {next && <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Up next</p>}
                  <p className={cn("break-words text-sm", item.done ? "text-muted-foreground" : "font-semibold")}>
                    {item.label}
                    <span className="sr-only">{item.done ? " (done)" : " (not done yet)"}</span>
                  </p>
                </div>
                {next && (
                  <Button type="button" className="col-span-2 min-h-11 rounded-full sm:col-span-1" onClick={() => onGo(item)}>{item.action}</Button>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={onGuide} className="mt-2 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          How Tripful works
        </button>
      </div>
    </section>
  );
}
