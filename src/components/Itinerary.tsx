import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, CalendarPlus, GripVertical, Lock, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  OVERLOAD_HOURS,
  placeActivity,
  removeFromItinerary,
  setPlanSlots,
  setPlanTime,
  slotHours,
  slotKey,
  slots,
  tripDays,
  unplannedActivities,
  usd,
  type Activity,
  type Itinerary,
  type SetPlan,
  type TripState,
} from "@/lib/trip";

export const BLOCKED_MESSAGE = "That time is taken by a set plan. Pick another slot.";

const dayLabel = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const hrs = (h: number) => `${Math.round(h * 10) / 10}h`;

type DndProps = {
  itinerary: Itinerary;
  activities: Activity[];
  /** Slots covered by a set plan; nothing can be dropped there. */
  blocked?: Record<string, unknown> | undefined;
  onChange: (it: Itinerary) => void;
  children: React.ReactNode;
};

/** Drag and drop is a desktop shortcut only; with `enabled` off nothing drag-related is mounted. */
export function ItineraryDnd({ enabled = true, children, ...rest }: DndProps & { enabled?: boolean }) {
  return enabled ? <DndShell {...rest}>{children}</DndShell> : <>{children}</>;
}

function DndShell({ itinerary, activities, blocked, onChange, children }: DndProps) {
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onStart = (e: DragStartEvent) => setDragging((e.active.data.current?.["activityId"] as string) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const id = e.active.data.current?.["activityId"] as string | undefined;
    const over = e.over?.data.current as { slot?: string; activityId?: string } | undefined;
    if (!id || !over?.slot) return;
    if (over.activityId === id) return;
    if (blocked?.[over.slot]) { toast.message(BLOCKED_MESSAGE); return; }
    const target = itinerary[over.slot] ?? [];
    // Dropped on a card: take its place (works for reorders up or down after removal).
    const index = over.activityId ? target.indexOf(over.activityId) : undefined;
    onChange(placeActivity(itinerary, id, over.slot, index));
  };
  const active = activities.find((a) => a.id === dragging);
  return (
    <DndContext id="itinerary" sensors={sensors} collisionDetection={closestCenter} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      {children}
      <DragOverlay>
        {active && (
          <div className="rounded-xl border-2 border-primary bg-card px-3 py-2 text-sm font-semibold shadow-pop">{active.name}</div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/** Wraps a results card so it can be dragged onto the itinerary. */
export function DraggableActivity({ id, enabled = true, children }: { id: string; enabled?: boolean; children: React.ReactNode }) {
  return enabled ? <DraggableCard id={id}>{children}</DraggableCard> : <>{children}</>;
}

function DraggableCard({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `new:${id}`, data: { activityId: id }, attributes: { role: "group", roleDescription: "draggable activity" } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("touch-manipulation", isDragging && "opacity-40")}>
      {children}
    </div>
  );
}

/** Tap-based alternative to dragging: "Add to Day 2, Evening". */
export function SlotPicker({
  state,
  onPick,
  label = "Add to itinerary",
  variant = "outline",
  tap = false,
}: {
  state: TripState;
  onPick: (key: string) => void;
  label?: string;
  variant?: "outline" | "ghost" | "default";
  /** Phone-sized tap targets. */
  tap?: boolean;
}) {
  const days = tripDays(state.input);
  const blocked = setPlanSlots(state.input);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant={variant} className={cn("rounded-full", tap && "min-h-11")} onPointerDown={(e) => e.stopPropagation()}>
          <CalendarPlus className="size-4" />{label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
        {days.map((d, i) => (
          <div key={d}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>Day {i + 1} · {dayLabel(d)}</DropdownMenuLabel>
            {slots.map((s) => (
              <DropdownMenuItem key={s.id} className={cn(tap && "min-h-11")} disabled={!!blocked[slotKey(i, s.id)]} onSelect={() => onPick(slotKey(i, s.id))}>
                {blocked[slotKey(i, s.id)] ? <><Lock className="size-3.5" />Day {i + 1}, {s.label} · set plan</> : <>Add to Day {i + 1}, {s.label}</>}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ItineraryBoard({
  state,
  onChange,
  readOnly = false,
  tapOnly = false,
  onEditPlan,
  badge,
}: {
  state: TripState;
  onChange?: (it: Itinerary) => void;
  readOnly?: boolean;
  /** Phones and touch screens: no dragging; items get Move / Remove and empty slots an "Add activity" list. */
  tapOnly?: boolean;
  /** Shown as "Edit plan" on set-plan cards; leave out for read-only viewers. */
  onEditPlan?: ((p: SetPlan) => void) | undefined;
  /** Read-only views only: a short status shown on an activity, such as "Booked". */
  badge?: ((activityId: string) => string | undefined) | undefined;
}) {
  const days = tripDays(state.input);
  const [tab, setTab] = useState(0);
  const it = state.itinerary ?? {};
  const acts = state.suggestions.activities;
  const blocked = setPlanSlots(state.input);
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-2 md:hidden print:hidden" role="tablist" aria-label="Trip days">
        {days.map((d, i) => (
          <button
            key={d}
            role="tab"
            aria-selected={tab === i}
            onClick={() => setTab(i)}
            className={cn("min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold", tab === i ? "bg-ink text-ink-foreground" : "bg-muted text-muted-foreground")}
          >
            Day {i + 1}
          </button>
        ))}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 print:block print:space-y-3 print:overflow-visible">
        {days.map((d, i) => (
          <div key={d} className={cn("w-full shrink-0 rounded-2xl bg-card p-3 shadow-card md:w-64 print:block print:w-full print:break-inside-avoid print:shadow-none", tab === i ? "block" : "hidden md:block")}>
            <h3 className="font-bold">Day {i + 1} <span className="font-normal text-muted-foreground">· {dayLabel(d)}</span></h3>
            <div className="mt-2 space-y-2">
              {slots.map((s) => {
                const key = slotKey(i, s.id);
                const ids = (it[key] ?? []).filter((id) => acts.some((a) => a.id === id));
                const h = slotHours(ids, acts);
                const plans = blocked[key];
                if (plans) {
                  const body = { label: s.label, plans, ids, acts, badge, onEditPlan: readOnly ? undefined : onEditPlan };
                  if (readOnly || !onChange) return <LockedSlot key={key} {...body} />;
                  return tapOnly
                    ? <LockedSlot key={key} {...body}>{ids.map((id) => <TapItem key={id} a={acts.find((a) => a.id === id)!} state={state} onChange={onChange} />)}</LockedSlot>
                    : <DroppableLockedSlot key={key} {...body} slot={key} state={state} onChange={onChange} />;
                }
                return readOnly ? (
                  <SlotShell key={key} label={s.label} hours={h}>
                    {ids.map((id) => <ItemBody key={id} a={acts.find((a) => a.id === id)!} badge={badge?.(id)} />)}
                  </SlotShell>
                ) : tapOnly ? (
                  <SlotShell key={key} label={s.label} hours={h}>
                    {ids.map((id) => <TapItem key={id} a={acts.find((a) => a.id === id)!} state={state} onChange={onChange!} />)}
                    {!ids.length && <AddActivityMenu state={state} place={`Day ${i + 1}, ${s.label}`} onPick={(id) => onChange!(placeActivity(it, id, key))} />}
                  </SlotShell>
                ) : (
                  <EditableSlot key={key} slot={key} label={s.label} hours={h} ids={ids} acts={acts} state={state} onChange={onChange!} />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlotShell({ label, hours, children, dropRef, over }: { label: string; hours: number; children: React.ReactNode; dropRef?: (el: HTMLElement | null) => void; over?: boolean }) {
  const heavy = hours > OVERLOAD_HOURS;
  return (
    <div ref={dropRef} className={cn("min-h-16 rounded-xl border-2 border-dashed p-2 transition", over ? "border-primary bg-secondary/50" : "border-border")}>
      <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <span>{label}</span>
        {hours > 0 && <span>{hrs(hours)}</span>}
      </div>
      {heavy && (
        <p className="mb-1 flex items-center gap-1 rounded-lg bg-destructive/10 px-2 py-1 text-xs text-destructive">
          <AlertTriangle className="size-3.5" />Packed — over {OVERLOAD_HOURS}h planned
        </p>
      )}
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function SetPlanCard({ plan, first, onEdit }: { plan: SetPlan; first: boolean; onEdit?: (() => void) | undefined }) {
  return (
    <div className="rounded-lg border-2 border-primary bg-secondary p-2 text-secondary-foreground">
      <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary"><Lock className="size-3" />Set plan · Locked</p>
      <p className="break-words text-sm font-semibold">{plan.name}</p>
      <p className="break-words text-xs">
        {first ? setPlanTime(plan) : `Continues · ${setPlanTime(plan)}`}
        {plan.place ? ` · ${plan.place}` : ""}
        {first && plan.costPerPerson != null ? ` · ${usd(plan.costPerPerson)}/pp` : ""}
      </p>
      {onEdit && <Button type="button" size="sm" variant="outline" className="mt-1.5 h-9 rounded-full bg-card" onClick={onEdit}>Edit plan</Button>}
    </div>
  );
}

type LockedProps = {
  label: string; plans: { plan: SetPlan; first: boolean }[]; ids: string[]; acts: Activity[];
  onEditPlan?: ((p: SetPlan) => void) | undefined;
  badge?: ((activityId: string) => string | undefined) | undefined;
};

/** A slot covered by a set plan: shows the plan, takes no new activities. */
function LockedSlot({ label, plans, ids, acts, onEditPlan, badge, dropRef, over, children }: LockedProps & { dropRef?: (el: HTMLElement | null) => void; over?: boolean; children?: React.ReactNode }) {
  return (
    <div ref={dropRef} className={cn("min-h-16 rounded-xl border-2 p-2 transition", over ? "border-destructive bg-destructive/10" : "border-primary/40 bg-secondary/40")}>
      <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <span>{label}</span>
        <span className="inline-flex items-center gap-1"><Lock className="size-3" />{over ? "Taken by a set plan" : "Blocked"}</span>
      </div>
      <div className="space-y-1.5">
        {plans.map(({ plan, first }) => <SetPlanCard key={plan.id} plan={plan} first={first} onEdit={onEditPlan ? () => onEditPlan(plan) : undefined} />)}
        {ids.length > 0 && (
          <p className="flex items-center gap-1 rounded-lg bg-destructive/10 px-2 py-1 text-xs text-destructive">
            <AlertTriangle className="size-3.5 shrink-0" />Overlaps the set plan. Move or remove:
          </p>
        )}
        {children ?? ids.map((id) => <div key={id} className="rounded-lg bg-muted/60 p-1.5"><ItemBody a={acts.find((a) => a.id === id)!} badge={badge?.(id)} /></div>)}
      </div>
    </div>
  );
}

/** Editable version: still a drop target so a drop here is refused instead of landing in a neighbouring slot. */
function DroppableLockedSlot({ slot, state, onChange, ...body }: LockedProps & { slot: string; state: TripState; onChange: (it: Itinerary) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slot}`, data: { slot } });
  return (
    <LockedSlot {...body} dropRef={setNodeRef} over={isOver}>
      <SortableContext items={body.ids.map((id) => `it:${id}`)} strategy={verticalListSortingStrategy}>
        {body.ids.map((id) => <SortableItem key={id} a={body.acts.find((a) => a.id === id)!} slot={slot} state={state} onChange={onChange} />)}
      </SortableContext>
    </LockedSlot>
  );
}

function ItemBody({ a, badge }: { a: Activity; badge?: string | undefined }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{a.name}</p>
      {badge && <p className={cn("mb-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", badge === "Booked" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{badge}</p>}
      <p className="text-xs text-muted-foreground">~{usd(a.costPerPerson)}/pp{a.durationHours ? ` · ${hrs(a.durationHours)}` : ""}</p>
    </div>
  );
}

/** The day-and-time list behind every "Move" button; slots under a set plan can't be chosen. */
function MoveMenu({ a, state, onChange, tap = false, children }: { a: Activity; state: TripState; onChange: (it: Itinerary) => void; tap?: boolean; children: React.ReactNode }) {
  const it = state.itinerary ?? {};
  const blocked = setPlanSlots(state.input);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
        {tripDays(state.input).map((d, i) => (
          <div key={d}>
            <DropdownMenuLabel>Day {i + 1}</DropdownMenuLabel>
            {slots.map((s) => (
              <DropdownMenuItem key={s.id} className={cn(tap && "min-h-11")} disabled={!!blocked[slotKey(i, s.id)]} onSelect={() => onChange(placeActivity(it, a.id, slotKey(i, s.id)))}>
                {blocked[slotKey(i, s.id)] ? <><Lock className="size-3.5" />Day {i + 1}, {s.label} · set plan</> : <>Move to Day {i + 1}, {s.label}</>}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Phone version of an itinerary item: no drag handle, plain "Move" and "Remove" buttons. */
function TapItem({ a, state, onChange }: { a: Activity; state: TripState; onChange: (it: Itinerary) => void }) {
  return (
    <div className="rounded-lg bg-muted/60 p-2">
      <ItemBody a={a} />
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <MoveMenu a={a} state={state} onChange={onChange} tap>
          <Button type="button" variant="outline" className="min-h-11 rounded-full bg-card" aria-label={`Move ${a.name}`}><CalendarPlus className="size-4" />Move</Button>
        </MoveMenu>
        <Button type="button" variant="outline" className="min-h-11 rounded-full bg-card" aria-label={`Remove ${a.name}`} onClick={() => onChange(removeFromItinerary(state.itinerary ?? {}, a.id))}>
          <Trash2 className="size-4" />Remove
        </Button>
      </div>
    </div>
  );
}

/** Phone path for an empty slot: pick one of the activities that isn't planned yet. */
function AddActivityMenu({ state, place, onPick }: { state: TripState; place: string; onPick: (id: string) => void }) {
  const options = unplannedActivities(state);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 w-full rounded-full bg-card" aria-label={`Add activity to ${place}`}><Plus className="size-4" />Add activity</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="max-h-80 w-(--radix-dropdown-menu-trigger-width) min-w-64 overflow-y-auto">
        <DropdownMenuLabel>Add to {place}</DropdownMenuLabel>
        {options.length ? options.map((a) => (
          <DropdownMenuItem key={a.id} className="min-h-11 flex-col items-start gap-0" onSelect={() => onPick(a.id)}>
            <span className="font-semibold">{a.name}</span>
            <span className="text-xs text-muted-foreground">{a.costUnknown ? "Cost TBD" : `~${usd(a.costPerPerson)}/pp`}{a.durationHours ? ` · ${hrs(a.durationHours)}` : ""}</span>
          </DropdownMenuItem>
        )) : (
          <DropdownMenuItem disabled className="min-h-11">Every activity is already planned.</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EditableSlot({ slot, label, hours, ids, acts, state, onChange }: { slot: string; label: string; hours: number; ids: string[]; acts: Activity[]; state: TripState; onChange: (it: Itinerary) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slot}`, data: { slot } });
  return (
    <SlotShell label={label} hours={hours} dropRef={setNodeRef} over={isOver}>
      <SortableContext items={ids.map((id) => `it:${id}`)} strategy={verticalListSortingStrategy}>
        {ids.map((id) => (
          <SortableItem key={id} a={acts.find((a) => a.id === id)!} slot={slot} state={state} onChange={onChange} />
        ))}
      </SortableContext>
      {!ids.length && <p className="py-1 text-center text-xs text-muted-foreground">Drop an activity here</p>}
    </SlotShell>
  );
}

function SortableItem({ a, slot, state, onChange }: { a: Activity; slot: string; state: TripState; onChange: (it: Itinerary) => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: `it:${a.id}`, data: { slot, activityId: a.id } });
  const it = state.itinerary ?? {};
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-center gap-1 rounded-lg bg-muted/60 p-1.5", isDragging && "opacity-40")}
    >
      <button type="button" aria-label={`Drag ${a.name}`} className="cursor-grab touch-none text-muted-foreground" {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <ItemBody a={a} />
      <MoveMenu a={a} state={state} onChange={onChange}>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Move ${a.name}`}><CalendarPlus className="size-3.5" /></Button>
      </MoveMenu>
      <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${a.name}`} onClick={() => onChange(removeFromItinerary(it, a.id))}>
        <X className="size-3.5" />
      </Button>
    </div>
  );
}
