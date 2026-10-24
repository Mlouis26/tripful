import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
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
import { AlertTriangle, CalendarPlus, GripVertical, X } from "lucide-react";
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
  slotHours,
  slotKey,
  slots,
  tripDays,
  usd,
  type Activity,
  type Itinerary,
  type TripState,
} from "@/lib/trip";

const dayLabel = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const hrs = (h: number) => `${Math.round(h * 10) / 10}h`;

export function ItineraryDnd({
  itinerary,
  activities,
  onChange,
  children,
}: {
  itinerary: Itinerary;
  activities: Activity[];
  onChange: (it: Itinerary) => void;
  children: React.ReactNode;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onStart = (e: DragStartEvent) => setDragging((e.active.data.current?.activityId as string) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const id = e.active.data.current?.activityId as string | undefined;
    const over = e.over?.data.current as { slot?: string; activityId?: string } | undefined;
    if (!id || !over?.slot) return;
    if (over.activityId === id) return;
    const target = itinerary[over.slot] ?? [];
    let index = over.activityId ? target.indexOf(over.activityId) : undefined;
    // Moving down within the same slot: land after the hovered card.
    const from = target.indexOf(id);
    if (index !== undefined && from !== -1 && from < index) index = index;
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
export function DraggableActivity({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `new:${id}`, data: { activityId: id } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} aria-roledescription="draggable activity" className={cn("touch-manipulation", isDragging && "opacity-40")}>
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
}: {
  state: TripState;
  onPick: (key: string) => void;
  label?: string;
  variant?: "outline" | "ghost" | "default";
}) {
  const days = tripDays(state.input);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant={variant} className="rounded-full" onPointerDown={(e) => e.stopPropagation()}>
          <CalendarPlus className="size-4" />{label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
        {days.map((d, i) => (
          <div key={d}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>Day {i + 1} · {dayLabel(d)}</DropdownMenuLabel>
            {slots.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => onPick(slotKey(i, s.id))}>
                Add to Day {i + 1}, {s.label}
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
}: {
  state: TripState;
  onChange?: (it: Itinerary) => void;
  readOnly?: boolean;
}) {
  const days = tripDays(state.input);
  const [tab, setTab] = useState(0);
  const it = state.itinerary ?? {};
  const acts = state.suggestions.activities;
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-2 md:hidden" role="tablist" aria-label="Trip days">
        {days.map((d, i) => (
          <button
            key={d}
            role="tab"
            aria-selected={tab === i}
            onClick={() => setTab(i)}
            className={cn("shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold", tab === i ? "bg-ink text-ink-foreground" : "bg-muted text-muted-foreground")}
          >
            Day {i + 1}
          </button>
        ))}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {days.map((d, i) => (
          <div key={d} className={cn("w-full shrink-0 rounded-2xl bg-card p-3 shadow-card md:w-64", tab === i ? "block" : "hidden md:block")}>
            <h3 className="font-bold">Day {i + 1} <span className="font-normal text-muted-foreground">· {dayLabel(d)}</span></h3>
            <div className="mt-2 space-y-2">
              {slots.map((s) => {
                const key = slotKey(i, s.id);
                const ids = (it[key] ?? []).filter((id) => acts.some((a) => a.id === id));
                const h = slotHours(ids, acts);
                return readOnly ? (
                  <SlotShell key={key} label={s.label} hours={h}>
                    {ids.map((id) => <ItemBody key={id} a={acts.find((a) => a.id === id)!} />)}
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

function ItemBody({ a }: { a: Activity }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{a.name}</p>
      <p className="text-xs text-muted-foreground">~{usd(a.costPerPerson)}/pp{a.durationHours ? ` · ${hrs(a.durationHours)}` : ""}</p>
    </div>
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-7" aria-label={`Move ${a.name}`}><CalendarPlus className="size-3.5" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
          {tripDays(state.input).map((d, i) => (
            <div key={d}>
              <DropdownMenuLabel>Day {i + 1}</DropdownMenuLabel>
              {slots.map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => onChange(placeActivity(it, a.id, slotKey(i, s.id)))}>
                  Move to Day {i + 1}, {s.label}
                </DropdownMenuItem>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${a.name}`} onClick={() => onChange(removeFromItinerary(it, a.id))}>
        <X className="size-3.5" />
      </Button>
      <span className="sr-only">{slot}</span>
    </div>
  );
}
