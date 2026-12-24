import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ActivityFormDialog } from "@/components/Activities";
import { addGroupActivity, deleteGroupActivity, setAutoVoteActivities, updateGroupActivity } from "@/lib/group.functions";
import type { GroupCreds } from "@/lib/group-store";
import { groupActivityRef, toActivity, type GroupActivityView, type GroupView } from "@/lib/group";
import { activityToForm } from "@/lib/activities";
import type { Activity } from "@/lib/trip";
import type { GroupHooks } from "@/components/TripPlanner";

/** Wires guest submissions into TripPlanner: the add form, per-card edit/delete, organizer auto-vote setting. */
export function useGroupActivityHooks(g: GroupView, creds: GroupCreds, refresh: () => void): GroupHooks & { dialog: React.ReactNode } {
  const add = useServerFn(addGroupActivity);
  const upd = useServerFn(updateGroupActivity);
  const del = useServerFn(deleteGroupActivity);
  const auto = useServerFn(setAutoVoteActivities);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GroupActivityView | null>(null);
  const isOrg = !!g.me?.isOrganizer;
  const closed = g.status === "finalized";
  const find = (a: Activity) => g.activities.find((x) => groupActivityRef(x.id) === a.id);
  const canEdit = (a: Activity) => { if (closed) return null; const row = find(a); return !!row && (isOrg || row.memberId === g.me?.id) ? row : null; };

  return {
    onAdd: () => { if (!closed) { setEditing(null); setOpen(true); } },
    mine: (a) => !!g.me && find(a)?.memberId === g.me.id,
    settings: isOrg ? (
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Switch checked={g.autoVoteActivities} disabled={closed} onCheckedChange={(v) => auto({ data: { ...creds, on: v } }).then(refresh, () => toast.error("Couldn't save."))} />
        <span className="text-muted-foreground">Put new ideas in the Vote tab automatically</span>
      </label>
    ) : null,
    onEdit: (a) => { const row = canEdit(a); return row ? () => { setEditing(row); setOpen(true); } : undefined; },
    onRemove: (a) => {
      const row = canEdit(a);
      return row ? () => void del({ data: { ...creds, activityId: row.id } }).then(() => { toast.success("Removed"); refresh(); }, (e) => toast.error(e instanceof Error ? e.message : "Couldn't remove.")) : undefined;
    },
    dialog: open && !closed ? (
      <ActivityFormDialog
        key={editing?.id ?? "new"}
        open={open}
        onOpenChange={setOpen}
        shared
        people={g.trip.input.people}
        initial={editing ? activityToForm(toActivity(editing)) : null}
        onSubmit={async (d) => {
          const fields = { name: d.name, costPerPerson: d.costPerPerson, link: d.link, notes: d.notes, durationHours: d.durationHours };
          if (editing) {
            await upd({ data: { ...creds, ...fields, category: editing.category, activityId: editing.id } });
            toast.success("Saved");
          } else {
            const r = await add({ data: { ...creds, ...fields, category: "Group idea" } });
            toast.success("Activity added", { description: r.voted ? "It's in the vote too." : undefined });
          }
          refresh();
        }}
      />
    ) : null,
  };
}
