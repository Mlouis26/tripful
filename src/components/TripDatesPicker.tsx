import { useState } from "react";
import { CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { nightsBetween, pickTripDate } from "@/lib/trip";
import { cn } from "@/lib/utils";

const toDate = (s: string) => (s ? new Date(s + "T00:00:00") : undefined);
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const short = (s: string) => toDate(s)!.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function TripDatesPicker({ checkIn, checkOut, onChange }: { checkIn: string; checkOut: string; onChange: (r: { checkIn: string; checkOut: string }) => void }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<Date>(() => toDate(checkIn) ?? new Date());
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = toDate(checkIn);
  const awaitingReturn = !!checkIn && !checkOut;
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const disabled = [{ before: today }];
  const label = checkIn && checkOut ? `${short(checkIn)} - ${short(checkOut)}` : checkIn ? `${short(checkIn)} - Pick return` : "Pick your dates";

  return (
    <div>
      <span className="mb-1 block text-sm font-semibold">Trip dates</span>
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setMonth(from ?? today); }}>
        <div className="flex gap-2">
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" aria-label={`Trip dates: ${label}`} className={cn("h-10 flex-1 justify-start font-normal", !checkIn && "text-muted-foreground")}>
              <CalendarDays className="size-4" />
              <span className="truncate">{label}</span>
              {nights > 0 && <span className="ml-auto text-xs text-muted-foreground">{nights} night{nights === 1 ? "" : "s"}</span>}
            </Button>
          </PopoverTrigger>
          {checkIn && (
            <Button type="button" variant="ghost" size="icon" aria-label="Clear dates" onClick={() => onChange({ checkIn: "", checkOut: "" })}>
              <X className="size-4" />
            </Button>
          )}
        </div>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="range"
            selected={from ? { from, to: toDate(checkOut) } : undefined}
            onSelect={(_range, day, mods) => {
              if (mods["disabled"]) return;
              const next = pickTripDate({ from: checkIn, to: checkOut }, toIso(day));
              onChange({ checkIn: next.from, checkOut: next.to });
              setMonth(toDate(next.from)!);
              if (next.to) setOpen(false);
            }}
            month={month}
            onMonthChange={setMonth}
            numberOfMonths={isMobile ? 1 : 2}
            disabled={disabled}
            initialFocus
            className="pointer-events-auto p-3"
          />
          <p className="border-t px-3 py-2 text-center text-sm text-muted-foreground" aria-live="polite">
            {awaitingReturn ? "Now pick your return date. Click an earlier date to change check-in." : nights ? `${nights} night${nights === 1 ? "" : "s"}` : "Pick your check-in date"}
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
