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

/** "Venmo @x · Zelle y · Cash App $z" from the details the organizer saved; empty when there are none. */
export function payHow(s: PaymentSettings) {
  return [s.venmo && `Venmo @${s.venmo.replace(/^@/, "")}`, s.zelle && `Zelle ${s.zelle}`, s.cashapp && `Cash App $${s.cashapp.replace(/^\$/, "")}`].filter(Boolean).join(" · ");
}

export function paymentReminder(destination: string, rows: { name: string; balance: number; due: { amount: number; dueDate: string | null } | null }[], s: PaymentSettings) {
  const owing = rows.filter((r) => r.balance > 0.5);
  if (!owing.length) return `Everyone's paid up for ${destination} — thank you!`;
  const lines = owing.map((r) => `• ${r.name}: ${fmt(r.balance)} left${r.due ? ` — ${fmt(r.due.amount)} due ${date(r.due.dueDate)}` : ""}`);
  const how = payHow(s);
  return `Payment reminder for our ${destination} trip 💸\n${lines.join("\n")}${how ? `\nPay via ${how}` : ""}\nAmounts are estimates and may change if plans change.`;
}

// ---- Nudges: who is overdue or due soon, and what to tell them ----

export const DUE_SOON_DAYS = 7;
const DAY_MS = 86400000;
const utc = (iso: string) => Date.parse(iso + "T00:00:00Z");
/** Today's date as the person's own calendar shows it (YYYY-MM-DD). */
export function localToday(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Everything due so far: every payment step whose date has passed or falls within 7 days, minus what has been paid.
 * The date is the earliest unmet step's. Null when nothing is unmet inside that window.
 */
export function dueNow(owed: number, paid: number, milestones: Milestone[], today: string) {
  const sched = scheduleFor(owed, milestones);
  const first = sched.find((x) => x.cumulative > paid + 0.5);
  if (!first) return null;
  const horizon = new Date(utc(today) + DUE_SOON_DAYS * DAY_MS).toISOString().slice(0, 10);
  const inWindow = sched.filter((x) => x.dueDate <= horizon);
  const amount = round((inWindow[inWindow.length - 1]?.cumulative ?? 0) - paid);
  if (!(amount > 0.5)) return null;
  return { amount, dueDate: first.dueDate, days: Math.round((utc(first.dueDate) - utc(today)) / DAY_MS) };
}

export function dueLabel(days: number) {
  if (days === 0) return "Due today";
  const n = Math.abs(days);
  return `${days < 0 ? "Overdue" : "Due in"} ${n} ${n === 1 ? "day" : "days"}`;
}

export type Nudge = { id: string; name: string; balance: number; amount: number; dueDate: string; days: number; label: string };
/** Guests with a balance who are overdue or due within 7 days, longest overdue first. Never the organizer or a covered guest. */
export function nudgeList(
  rows: { id: string; name: string; isOrganizer: boolean; covered?: boolean | undefined; owed: number; paid: number }[],
  milestones: Milestone[], today: string,
): Nudge[] {
  const out: Nudge[] = [];
  for (const r of rows) {
    if (r.isOrganizer || r.covered) continue;
    const balance = round(r.owed - r.paid);
    if (!(balance > 0.5)) continue;
    const due = dueNow(r.owed, r.paid, milestones, today);
    if (due) out.push({ id: r.id, name: r.name, balance, ...due, label: dueLabel(due.days) });
  }
  return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

/** One guest's reminder: their own amount due now and its date, how to pay, and the trip link. */
export function personalReminder(to: { name: string; amount: number; dueDate: string | null }, destination: string, url: string, s: PaymentSettings) {
  const how = payHow(s);
  return [
    `Hi ${firstName(to.name)}, a reminder for our ${destination} trip: ${fmt(to.amount)} is due ${date(to.dueDate)}.`,
    how && `Pay via ${how}`,
    `Trip details: ${url}`,
    "Amounts may change if plans change.",
  ].filter(Boolean).join("\n");
}

/** The group reminder: no names or amounts unless the organizer asks for them. */
export function groupReminder(destination: string, url: string, rows: Parameters<typeof paymentReminder>[1], s: PaymentSettings, includeNames = false) {
  if (!includeNames) return `Friendly reminder: payments for our ${destination} trip are due soon. See your share and how to pay here: ${url}`;
  return `${paymentReminder(destination, rows, s)}\nTrip details: ${url}`;
}
