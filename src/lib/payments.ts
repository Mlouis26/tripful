// Payment tracker: pure math for who owes what. No real payments are processed — we only link out.
import { calcTotals, type TripState } from "./trip";
import { flightFares, flightTotals } from "./flights";

export type FlightSplit = "even" | "own";
export type Milestone = { id: string; label: string; percent: number; dueDate: string }; // YYYY-MM-DD
export type PaymentMethod = "venmo" | "zelle" | "cashapp" | "cash" | "other";
export type PaymentSettings = {
  flightSplit?: FlightSplit;
  /** Estimated round-trip fare per traveler, keyed by departure city. A price entered on a saved flight replaces it. */
  fares?: Record<string, number>;
  milestones?: Milestone[];
  /** Member who goes free when the trip's free-share toggle is on. */
  honoreeId?: string | null;
  venmo?: string;
  cashapp?: string;
  zelle?: string;
};
export type PaymentRow = { id: string; memberId: string; amount: number; method: PaymentMethod; note: string; owedAtRecord: number; receivedAt: string };
export type Status = "Unpaid" | "Partial" | "Paid";

export const methodLabels: Record<PaymentMethod, string> = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", cash: "Cash", other: "Other" };

const round = (n: number) => Math.round(n * 100) / 100;

export function defaultMilestones(checkIn: string, today = new Date().toISOString().slice(0, 10)): Milestone[] {
  const start = Date.parse(checkIn + "T00:00:00Z");
  const before = Number.isNaN(start) ? today : new Date(start - 30 * 86400000).toISOString().slice(0, 10);
  return [
    { id: "m1", label: "Deposit at booking", percent: 25, dueDate: today },
    { id: "m2", label: "Remainder", percent: 75, dueDate: before < today ? today : before },
  ];
}

export function flightTotal(trip: TripState, fares: Record<string, number> = {}) {
  return flightTotals(trip.input, fares).total;
}

/**
 * Each member's share: the calculator's per-person cost (0 for the guest of honor when the free share is on),
 * plus flights — split evenly across payers, or each pays the fare from their own departure city.
 */
export function memberShares(trip: TripState, members: { id: string; origin?: string | null; covered?: boolean | undefined }[], s: PaymentSettings): Record<string, number> {
  const t = calcTotals(trip);
  // With a guest list, the guests marked "covered by the group" owe nothing; otherwise it is the one chosen guest.
  const freeId = trip.groomFree && members.length > 1 ? s.honoreeId ?? null : null;
  const isFree = (m: { id: string; covered?: boolean | undefined }) => (trip.covered != null ? !!m.covered : m.id === freeId);
  const payers = members.filter((m) => !isFree(m)).length || 1;
  const fares = Object.fromEntries(flightFares(trip.input, s.fares ?? {}).map((f) => [f.city, f.fare]));
  const evenFlight = flightTotal(trip, s.fares ?? {}) / payers;
  const out: Record<string, number> = {};
  for (const m of members) {
    const free = isFree(m);
    const flight = s.flightSplit === "own" ? (m.origin ? fares[m.origin] ?? 0 : 0) : free ? 0 : evenFlight;
    out[m.id] = round((free ? 0 : t.perPerson) + flight);
  }
  return out;
}

/** The organizer collects the money, so nobody may mark the organizer's own share as received. */
export function canRecordPaymentFor(target: { isOrganizer: boolean }) {
  return !target.isOrganizer;
}
/** The free share goes to a guest who joined the trip, never to the organizer who picks it. */
export function canGoFree(honoreeId: string | null | undefined, members: { id: string; isOrganizer: boolean }[]) {
  return !honoreeId || members.some((m) => m.id === honoreeId && !m.isOrganizer);
}
export const OWN_PAYMENT_ERROR = "You collect the money, so you can't mark your own share as received.";
export const HONOREE_ERROR = "The person who goes free has to be a guest, not the organizer.";

export function statusOf(owed: number, paid: number): Status {
  if (paid > 0 && paid >= owed - 0.5) return "Paid";
  if (paid > 0) return "Partial";
  return owed <= 0.5 ? "Paid" : "Unpaid";
}

/** Amount due per milestone for one person; the last milestone takes any rounding remainder. */
export function scheduleFor(owed: number, milestones: Milestone[]) {
  const sorted = [...milestones].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  let used = 0;
  let cum = 0;
  return sorted.map((m, i) => {
    const amount = i === sorted.length - 1 ? round(owed - used) : round((owed * m.percent) / 100);
    used = round(used + amount);
    cum = round(cum + amount);
    return { ...m, amount, cumulative: cum };
  });
}

/** Next unmet milestone given what's been paid: how much is still due by its date. */
export function nextDue(owed: number, paid: number, milestones: Milestone[]) {
  const sched = scheduleFor(owed, milestones);
  const m = sched.find((x) => x.cumulative > paid + 0.5);
  if (!m) return owed - paid > 0.5 ? { amount: round(owed - paid), dueDate: null as string | null, label: "Balance" } : null;
  return { amount: round(m.cumulative - paid), dueDate: m.dueDate as string | null, label: m.label };
}

/** True when the share changed since the last payment was recorded for this person. */
export function costChanged(owed: number, payments: PaymentRow[]) {
  const last = [...payments].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
  return last && Math.abs(last.owedAtRecord - owed) > 0.5 ? { was: last.owedAtRecord, now: owed } : null;
}

export function venmoLink(handle: string, amount: number, note: string) {
  const p = new URLSearchParams({ txn: "pay", recipients: handle.replace(/^@/, ""), amount: amount.toFixed(2), note });
  return `https://venmo.com/?${p}`;
}
export function cashAppLink(tag: string, amount: number) {
  return `https://cash.app/$${encodeURIComponent(tag.replace(/^\$/, ""))}/${amount.toFixed(2)}`;
}

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(n);
const date = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "before the trip");

export function paymentReminder(destination: string, rows: { name: string; balance: number; due: { amount: number; dueDate: string | null } | null }[], s: PaymentSettings) {
  const owing = rows.filter((r) => r.balance > 0.5);
  if (!owing.length) return `Everyone's paid up for ${destination} — thank you!`;
  const lines = owing.map((r) => `• ${r.name}: ${fmt(r.balance)} left${r.due ? ` — ${fmt(r.due.amount)} due ${date(r.due.dueDate)}` : ""}`);
  const how = [s.venmo && `Venmo @${s.venmo.replace(/^@/, "")}`, s.zelle && `Zelle ${s.zelle}`, s.cashapp && `Cash App $${s.cashapp.replace(/^\$/, "")}`].filter(Boolean).join(" · ");
  return `Payment reminder for our ${destination} trip 💸\n${lines.join("\n")}${how ? `\nPay via ${how}` : ""}\nAmounts are estimates and may change if plans change.`;
}
