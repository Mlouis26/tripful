import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Copy, ExternalLink, Plus, Save, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { GroupCreds } from "@/lib/group-store";
import type { GroupView } from "@/lib/group";
import { deletePayment, recordPayment, savePaymentSettings, setMemberOrigin } from "@/lib/group.functions";
import {
  canRecordPaymentFor, cashAppLink, costChanged, defaultMilestones, memberShares, methodLabels, nextDue, paymentReminder, scheduleFor, statusOf, venmoLink,
  type Milestone, type PaymentMethod, type PaymentSettings, type Status,
} from "@/lib/payments";
import type { TripState } from "@/lib/trip";
import { flightFares, flightStatusLabel, flightTotals } from "@/lib/flights";

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(n || 0);
const day = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—");

const badge: Record<Status, string> = {
  Paid: "bg-primary text-primary-foreground",
  Partial: "bg-accent text-accent-foreground",
  Unpaid: "bg-destructive/15 text-destructive",
};
function StatusBadge({ s }: { s: Status }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold", badge[s])}>{s}</span>;
}

export function PaymentsPanel({ g, creds, trip, refresh, copy, bookingIncrease = 0 }: {
  bookingIncrease?: number; g: GroupView; creds: GroupCreds; trip: TripState; refresh: () => void; copy: (text: string, msg: string) => void;
}) {
  const isOrg = !!g.me?.isOrganizer;
  const s = g.paymentSettings;
  const milestones = s.milestones?.length ? s.milestones : defaultMilestones(trip.input.checkIn);
  const shares = useMemo(() => memberShares(trip, g.members, s), [trip, g.members, s]);
  const rows = g.members.map((m) => {
    const owed = shares[m.id] ?? 0;
    const pays = g.payments.filter((p) => p.memberId === m.id);
    const paid = pays.reduce((a, p) => a + p.amount, 0);
    return { m, owed, pays, paid, balance: Math.max(0, owed - paid), status: statusOf(owed, paid), due: nextDue(owed, paid, milestones), changed: costChanged(owed, pays) };
  });
  // The organizer collects the money, so their own share is not part of what there is to collect.
  const totalCost = rows.filter((r) => canRecordPaymentFor(r.m)).reduce((a, r) => a + r.owed, 0);
  const pct = totalCost > 0 ? Math.min(100, (g.collected / totalCost) * 100) : 0;
  const changedCount = rows.filter((r) => r.changed).length;

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">
        Tripful doesn't process payments — it tracks them. Amounts use the cost calculator, with booked prices replacing estimates when entered.
      </p>
      <section className="rounded-3xl bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Collected from guests</p>
            <p className="font-display text-3xl font-extrabold">{money(g.collected)} <span className="text-base font-semibold text-muted-foreground">of {money(totalCost)}</span></p>
          </div>
          <p className="text-sm font-bold">{Math.round(pct)}%</p>
        </div>
        <Progress value={pct} className="mt-3 h-3" aria-label="Total collected vs total trip cost" />
      </section>

      {isOrg && (changedCount > 0 || bookingIncrease > 0) && (
        <div role="alert" className="flex gap-2 rounded-2xl border-2 border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="size-5 shrink-0 text-destructive" />
          <div>{bookingIncrease > 0 && <p><strong>Costs changed.</strong> Booked prices are {money(bookingIncrease)} per person above the estimate — balances below are up to date.</p>}{changedCount > 0 && <p><strong>Costs changed since payments were recorded.</strong> {changedCount} {changedCount === 1 ? "person's share has" : "people's shares have"} been recalculated — balances below are up to date.</p>}</div>
        </div>
      )}

      {isOrg ? <OrgTable g={g} creds={creds} rows={rows} refresh={refresh} trip={trip} s={s} /> : <MyBalance row={rows.find((r) => r.m.id === g.me?.id)} milestones={milestones} s={s} destination={trip.input.destination} copy={copy} />}

      {isOrg && (
        <Button
          variant="hero" className="rounded-full"
          onClick={() => copy(paymentReminder(trip.input.destination, rows.filter((r) => canRecordPaymentFor(r.m)).map((r) => ({ name: r.m.name, balance: r.balance, due: r.due })), s), "Payment reminder copied — paste it in your group chat")}
        >
          <Copy className="size-4" />Send reminder
        </Button>
      )}

      {isOrg && <Settings g={g} creds={creds} trip={trip} s={s} milestones={milestones} refresh={refresh} />}
    </div>
  );
}

type Row = { m: GroupView["members"][number]; owed: number; paid: number; balance: number; status: Status; pays: GroupView["payments"]; due: ReturnType<typeof nextDue>; changed: ReturnType<typeof costChanged> };

function OrgTable({ g, creds, rows, refresh, trip, s }: { g: GroupView; creds: GroupCreds; rows: Row[]; refresh: () => void; trip: TripState; s: PaymentSettings }) {
  const [open, setOpen] = useState<string | null>(null);
  const del = useServerFn(deletePayment);
  const setOrigin = useServerFn(setMemberOrigin);
  const cities = flightFares(trip.input).map((f) => f.city).filter(Boolean);
  return (
    <section className="overflow-hidden rounded-3xl bg-card shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="px-4 py-3">Name</th><th className="px-3 py-3 text-right">Owed</th><th className="px-3 py-3 text-right">Paid</th><th className="px-3 py-3 text-right">Balance</th><th className="px-3 py-3">Status</th><th className="px-3 py-3" /></tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <FragmentRow key={r.m.id}>
                <tr>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{r.m.name}</p>
                    {s.flightSplit === "own" && cities.length > 0 && (
                      <select
                        aria-label={`${r.m.name} flies from`}
                        className="mt-1 rounded-md border bg-background px-1.5 py-0.5 text-xs"
                        value={r.m.origin ?? ""}
                        onChange={async (e) => { await setOrigin({ data: { ...creds, targetId: r.m.id, origin: e.target.value || null } }); refresh(); }}
                      >
                        <option value="">Flies from…</option>
                        {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    )}
                    {r.changed && <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-destructive"><AlertTriangle className="size-3" />Was {money(r.changed.was)}, now {money(r.changed.now)}</p>}
                    {!canRecordPaymentFor(r.m) && <p className="mt-1 text-xs text-muted-foreground">Organizer. You collect the money, so your own share isn't marked as received.</p>}
                    {canRecordPaymentFor(r.m) && r.due && r.balance > 0.5 && <p className="text-xs text-muted-foreground">{money(r.due.amount)} due {day(r.due.dueDate)}</p>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{money(r.owed)}</td>
                  {canRecordPaymentFor(r.m) ? (
                    <>
                      <td className="px-3 py-3 text-right tabular-nums">{money(r.paid)}</td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">{money(r.balance)}</td>
                      <td className="px-3 py-3"><StatusBadge s={r.status} /></td>
                      <td className="px-3 py-3 text-right">
                        <Button size="sm" variant="outline" className="rounded-full" onClick={() => setOpen(open === r.m.id ? null : r.m.id)}>
                          <Plus className="size-4" />Payment
                        </Button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-3 text-right text-muted-foreground">—</td>
                      <td className="px-3 py-3 text-right text-muted-foreground">—</td>
                      <td className="px-3 py-3"><span className="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground">Organizer</span></td>
                      <td className="px-3 py-3" />
                    </>
                  )}
                </tr>
                {open === r.m.id && canRecordPaymentFor(r.m) && (
                  <tr className="bg-muted/30">
                    <td colSpan={6} className="px-4 py-3">
                      <RecordForm g={g} creds={creds} row={r} onDone={() => { setOpen(null); refresh(); }} />
                      {r.pays.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs">
                          {r.pays.map((p) => (
                            <li key={p.id} className="flex items-center gap-2">
                              <span className="font-semibold">{money(p.amount)}</span>
                              <span>{methodLabels[p.method]}</span>
                              <span className="text-muted-foreground">{new Date(p.receivedAt).toLocaleDateString()}</span>
                              {p.note && <span className="truncate text-muted-foreground">· {p.note}</span>}
                              <button className="ml-auto text-muted-foreground hover:text-destructive" aria-label="Delete payment" onClick={async () => { await del({ data: { ...creds, paymentId: p.id } }); refresh(); }}>
                                <Trash2 className="size-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                )}
              </FragmentRow>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function RecordForm({ creds, row, onDone }: { g: GroupView; creds: GroupCreds; row: Row; onDone: () => void }) {
  const rec = useServerFn(recordPayment);
  const [amount, setAmount] = useState(row.balance > 0 ? row.balance.toFixed(2) : "");
  const [method, setMethod] = useState<PaymentMethod>("venmo");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(amount);
        if (!(n > 0)) { toast.error("Enter an amount."); return; }
        setBusy(true);
        try {
          await rec({ data: { ...creds, targetId: row.m.id, amount: n, method, note, owedAtRecord: row.owed } });
          toast.success(`Marked ${money(n)} received from ${row.m.name}`);
          onDone();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't save.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-xs font-semibold">Amount<Input type="number" min="0" step="0.01" className="mt-1 h-9 w-28" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="text-xs font-semibold">Method
        <select className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {Object.entries(methodLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="min-w-40 flex-1 text-xs font-semibold">Note<Input className="mt-1 h-9" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. deposit" /></label>
      <Button type="submit" size="sm" variant="hero" className="h-9 rounded-full" disabled={busy}>Mark received</Button>
    </form>
  );
}

function MyBalance({ row, milestones, s, destination, copy }: { row?: Row | undefined; milestones: Milestone[]; s: PaymentSettings; destination: string; copy: (t: string, m: string) => void }) {
  if (!row) return null;
  const sched = scheduleFor(row.owed, milestones);
  const pay = row.due?.amount ?? row.balance;
  const note = `${destination} trip`;
  return (
    <section className="rounded-3xl bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Wallet className="size-5 text-primary" />Your balance</h2>
        <StatusBadge s={row.status} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[["Your share", row.owed], ["Paid", row.paid], ["Balance", row.balance]].map(([k, v]) => (
          <div key={k as string} className="rounded-2xl bg-muted/50 p-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-bold tabular-nums">{money(v as number)}</dd></div>
        ))}
      </dl>
      {row.changed && <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-destructive"><AlertTriangle className="size-4" />Your share changed from {money(row.changed.was)} to {money(row.changed.now)} because the plan changed.</p>}
      <h3 className="mt-4 text-sm font-bold">Due dates</h3>
      <ul className="mt-1 divide-y text-sm">
        {sched.map((m) => (
          <li key={m.id} className="flex justify-between py-2">
            <span>{m.label} <span className="text-muted-foreground">· {day(m.dueDate)}</span></span>
            <span className={cn("font-semibold tabular-nums", row.paid + 0.5 >= m.cumulative && "text-muted-foreground line-through")}>{money(m.amount)}</span>
          </li>
        ))}
      </ul>
      {row.balance > 0.5 && (s.venmo || s.cashapp || s.zelle) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {s.venmo && <Button asChild variant="hero" size="sm" className="rounded-full"><a href={venmoLink(s.venmo, pay, note)} target="_blank" rel="noreferrer">Pay {money(pay)} on Venmo<ExternalLink className="size-3.5" /></a></Button>}
          {s.cashapp && <Button asChild variant="outline" size="sm" className="rounded-full"><a href={cashAppLink(s.cashapp, pay)} target="_blank" rel="noreferrer">Cash App<ExternalLink className="size-3.5" /></a></Button>}
          {s.zelle && <Button variant="outline" size="sm" className="rounded-full" onClick={() => copy(s.zelle!, `Zelle info copied — send ${money(pay)} in your bank app`)}><Copy className="size-3.5" />Zelle: {s.zelle}</Button>}
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">The organizer marks payments as received. Only you and the organizer can see your balance.</p>
    </section>
  );
}

function Settings({ g, creds, trip, s, milestones, refresh }: { g: GroupView; creds: GroupCreds; trip: TripState; s: PaymentSettings; milestones: Milestone[]; refresh: () => void }) {
  const save = useServerFn(savePaymentSettings);
  const [d, setD] = useState<PaymentSettings>({ ...s, milestones });
  const [busy, setBusy] = useState(false);
  const fares = flightFares(trip.input, d.fares ?? {});
  const cities = fares.map((f) => f.city).filter(Boolean);
  const parts = flightTotals(trip.input, d.fares ?? {});
  const ms = d.milestones ?? [];
  const pctSum = ms.reduce((a, m) => a + m.percent, 0);
  const setM = (i: number, patch: Partial<Milestone>) => setD({ ...d, milestones: ms.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  return (
    <section className="space-y-5 rounded-3xl bg-card p-5 shadow-card">
      <h2 className="text-lg font-bold">Payment settings</h2>

      <div>
        <h3 className="text-sm font-bold">Flights</h3>
        <div className="mt-2 inline-flex rounded-full bg-muted p-1 text-sm" role="radiogroup" aria-label="Flight split">
          {(["even", "own"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={(d.flightSplit ?? "even") === k} onClick={() => setD({ ...d, flightSplit: k })}
              className={cn("rounded-full px-3 py-1 font-semibold", (d.flightSplit ?? "even") === k && "bg-card shadow-card")}>
              {k === "even" ? "Split evenly" : "Each pays their own"}
            </button>
          ))}
        </div>
        {cities.length ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {fares.map((f, i) => f.source === "booked" || f.source === "selected" ? (
              <p key={`${i}:${f.city}`} className="flex min-h-9 items-center justify-between gap-2 text-sm">
                <span>Round trip from <strong>{f.city}</strong> <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{flightStatusLabel[f.source]} · entered</span></span>
                <span className="shrink-0 font-semibold">{money(f.fare)} × {f.travelers}</span>
              </p>
            ) : (
              <label key={`${i}:${f.city}`} className="flex items-center justify-between gap-2 text-sm">
                <span>Round trip from <strong>{f.city}</strong> <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Estimate</span></span>
                <Input type="number" min="0" className="h-9 w-28" value={d.fares?.[f.city] ?? ""} placeholder="$"
                  onChange={(e) => setD({ ...d, fares: { ...(d.fares ?? {}), [f.city]: Math.max(0, Number(e.target.value) || 0) } })} />
              </label>
            ))}
            <p className="text-xs text-muted-foreground sm:col-span-2">Flights total ≈ {money(parts.total)}: {money(parts.entered)} from flights entered on the trip plan, {money(parts.estimated)} estimated. {d.flightSplit === "own" ? "Pick each person's departure city in the table above." : ""}</p>
          </div>
        ) : <p className="mt-2 text-xs text-muted-foreground">No departure cities on this trip, so flights aren't included.</p>}
      </div>

      {trip.covered != null ? (
        <p className="text-sm text-muted-foreground">{trip.covered > 0 ? `${trip.covered} covered by the group, so they owe nothing for the shared costs.` : "Nobody is covered by the group."} The organizer sets this in the guest list.</p>
      ) : trip.groomFree && (
        <label className="block text-sm">
          <span className="font-bold">Who goes free?</span>
          <select className="mt-1 block h-9 rounded-md border bg-background px-2" value={d.honoreeId ?? ""} onChange={(e) => setD({ ...d, honoreeId: e.target.value || null })}>
            <option value="">Nobody picked yet</option>
            {g.members.filter((m) => !m.isOrganizer).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <span className="mt-1 block text-xs text-muted-foreground">Pick a guest who has joined. The organizer can't be the one who goes free.</span>
        </label>
      )}

      <div>
        <h3 className="text-sm font-bold">Deposit schedule</h3>
        <ul className="mt-2 space-y-2">
          {ms.map((m, i) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2">
              <Input className="h-9 min-w-32 flex-1" value={m.label} maxLength={60} onChange={(e) => setM(i, { label: e.target.value })} aria-label="Milestone name" />
              <Input type="number" min="0" max="100" className="h-9 w-20" value={m.percent} onChange={(e) => setM(i, { percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} aria-label="Percent" />
              <span className="text-sm">%</span>
              <Input type="date" className="h-9 w-auto" value={m.dueDate} onChange={(e) => setM(i, { dueDate: e.target.value })} aria-label="Due date" />
              <button type="button" aria-label="Remove milestone" className="text-muted-foreground hover:text-destructive" onClick={() => setD({ ...d, milestones: ms.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <Button type="button" size="sm" variant="ghost" className="rounded-full" onClick={() => setD({ ...d, milestones: [...ms, { id: crypto.randomUUID().slice(0, 8), label: "Payment", percent: 0, dueDate: trip.input.checkIn }] })}>
            <Plus className="size-4" />Add milestone
          </Button>
          <span className={cn(pctSum !== 100 ? "text-destructive" : "text-muted-foreground")}>Adds up to {pctSum}%{pctSum !== 100 ? " — the last one covers whatever's left" : ""}</span>
        </div>
        <Button type="button" size="sm" variant="ghost" className="rounded-full" onClick={() => setD({ ...d, milestones: defaultMilestones(trip.input.checkIn) })}>Use 25% at booking + rest 30 days before</Button>
      </div>

      <div>
        <h3 className="text-sm font-bold">Where guests pay you</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="text-xs font-semibold">Venmo username<Input className="mt-1 h-9" placeholder="@you" value={d.venmo ?? ""} onChange={(e) => setD({ ...d, venmo: e.target.value })} /></label>
          <label className="text-xs font-semibold">Cash App $cashtag<Input className="mt-1 h-9" placeholder="$you" value={d.cashapp ?? ""} onChange={(e) => setD({ ...d, cashapp: e.target.value })} /></label>
          <label className="text-xs font-semibold">Zelle email or phone<Input className="mt-1 h-9" value={d.zelle ?? ""} onChange={(e) => setD({ ...d, zelle: e.target.value })} /></label>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Venmo and Cash App links open with the amount filled in. Zelle has no payment links, so guests get your Zelle info to copy.</p>
      </div>

      <Button
        variant="hero" className="rounded-full" disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await save({ data: { ...creds, settings: { ...d, milestones: ms.filter((m) => m.label.trim() && m.dueDate) } } });
            toast.success("Payment settings saved");
            refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Couldn't save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Save className="size-4" />Save settings
      </Button>
    </section>
  );
}
