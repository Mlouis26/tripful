import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { addGroupActivity, deleteGroupActivity, setAutoVoteActivities, updateGroupActivity } from "@/lib/group.functions";
import type { GroupCreds } from "@/lib/group-store";
import { groupActivityRef, type GroupActivityView, type GroupView } from "@/lib/group";
import { interestOptions, isHttpUrl, type Activity } from "@/lib/trip";
import type { GroupHooks } from "@/components/TripPlanner";

const categories = [...interestOptions, "Private chef", "Tour", "Class", "Event / concert", "Bar", "Restaurant"];

type Draft = { name: string; category: string; cost: string; link: string; notes: string };
const empty: Draft = { name: "", category: "Food", cost: "", link: "", notes: "" };

function ActivityForm({ open, onOpenChange, initial, onSubmit }: {
  open: boolean; onOpenChange: (o: boolean) => void; initial: Draft | null;
  onSubmit: (d: { name: string; category: string; costPerPerson: number | null; link: string | null; notes: string }) => Promise<void>;
}) {
  const [d, setD] = useState<Draft>(initial ?? empty);
  const [custom, setCustom] = useState(!!initial && !categories.includes(initial.category));
  const [busy, setBusy] = useState(false);
  const linkBad = !!d.link.trim() && !isHttpUrl(d.link.trim());
  const costBad = !!d.cost && (Number.isNaN(Number(d.cost)) || Number(d.cost) < 0);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial ? "Edit activity" : "Add your own activity"}</DialogTitle>
          <DialogDescription>It shows up for the whole group under “Suggested by the group”.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!d.name.trim() || linkBad || costBad || !d.category.trim()) return;
            setBusy(true);
            try {
              await onSubmit({
                name: d.name.trim(), category: d.category.trim(), notes: d.notes.trim(),
                costPerPerson: d.cost === "" ? null : Number(d.cost), link: d.link.trim() || null,
              });
              onOpenChange(false);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Couldn't save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Activity name *</span>
            <Input required maxLength={120} value={d.name} onChange={set("name")} placeholder="e.g. Hibachi dinner" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Category</span>
            {custom ? (
              <div className="flex gap-2">
                <Input maxLength={40} value={d.category} onChange={set("category")} placeholder="Your category" />
                <Button type="button" variant="ghost" onClick={() => { setCustom(false); setD((x) => ({ ...x, category: "Food" })); }}>List</Button>
              </div>
            ) : (
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={d.category}
                onChange={(e) => (e.target.value === "__custom" ? (setCustom(true), setD((x) => ({ ...x, category: "" }))) : set("category")(e))}
              >
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="__custom">Custom…</option>
              </select>
            )}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Est. cost / person</span>
              <Input type="number" min={0} inputMode="decimal" value={d.cost} onChange={set("cost")} placeholder="Optional" aria-invalid={costBad} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Link</span>
              <Input type="url" maxLength={500} value={d.link} onChange={set("link")} placeholder="https://… (optional)" aria-invalid={linkBad} />
              {linkBad && <span className="mt-1 block text-xs text-destructive">Enter a full link starting with https://</span>}
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Notes</span>
            <Textarea maxLength={500} value={d.notes} onChange={set("notes")} placeholder="e.g. needs reservation for 8, want it Saturday night" />
          </label>
          <DialogFooter>
            <Button type="submit" variant="hero" disabled={busy || !d.name.trim() || linkBad || costBad}>{busy ? "Saving…" : initial ? "Save" : "Add activity"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Wires guest submissions into TripPlanner: add button, per-card edit/delete, organizer auto-vote setting. */
export function useGroupActivityHooks(g: GroupView, creds: GroupCreds, refresh: () => void): GroupHooks & { dialog: React.ReactNode } {
  const add = useServerFn(addGroupActivity);
  const upd = useServerFn(updateGroupActivity);
  const del = useServerFn(deleteGroupActivity);
  const auto = useServerFn(setAutoVoteActivities);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GroupActivityView | null>(null);
  const isOrg = !!g.me?.isOrganizer;
  const find = (a: Activity) => g.activities.find((x) => groupActivityRef(x.id) === a.id);

  return {
    addButton: (
      <Button variant="hero" className="rounded-full" onClick={() => { setEditing(null); setOpen(true); }}>
        <Plus className="size-4" />Add your own activity
      </Button>
    ),
    settings: isOrg ? (
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={g.autoVoteActivities} onCheckedChange={(v) => auto({ data: { ...creds, on: v } }).then(refresh, () => toast.error("Couldn't save."))} />
        <span className="text-muted-foreground">Auto-add suggestions to the vote</span>
      </label>
    ) : null,
    actions: (a) => {
      const row = find(a);
      if (!row || (!isOrg && row.memberId !== g.me?.id)) return null;
      return (
        <>
          <Button size="sm" variant="ghost" className="rounded-full" onClick={() => { setEditing(row); setOpen(true); }}><Pencil className="size-4" />Edit</Button>
          <Button
            size="sm" variant="ghost" className="rounded-full"
            onClick={() => del({ data: { ...creds, activityId: row.id } }).then(() => { toast.success("Removed"); refresh(); }, (e) => toast.error(e instanceof Error ? e.message : "Couldn't remove."))}
          >
            <Trash2 className="size-4" />Delete
          </Button>
        </>
      );
    },
    dialog: open ? (
      <ActivityForm
        key={editing?.id ?? "new"}
        open={open}
        onOpenChange={setOpen}
        initial={editing ? { name: editing.name, category: editing.category, cost: editing.costPerPerson == null ? "" : String(editing.costPerPerson), link: editing.link ?? "", notes: editing.notes } : null}
        onSubmit={async (d) => {
          if (editing) {
            await upd({ data: { ...creds, ...d, activityId: editing.id } });
            toast.success("Saved");
          } else {
            const r = await add({ data: { ...creds, ...d } });
            toast.success("Activity added", { description: r.voted ? "It's in the vote too." : undefined });
          }
          refresh();
        }}
      />
    ) : null,
  };
}
