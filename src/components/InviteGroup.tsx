import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createGroup } from "@/lib/group.functions";
import { saveCreds } from "@/lib/group-store";
import type { TripState } from "@/lib/trip";

export function InviteGroup({ state, onCreated }: { state: TripState; onCreated?: (() => void) | undefined }) {
  const create = useServerFn(createGroup);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const c = await create({ data: { trip: state as never, name: name.trim() } });
      saveCreds(c);
      onCreated?.();
      const url = `${window.location.origin}/group/${c.groupId}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Invite link copied!", { description: "Send it to your group — they join with just a name." });
      } catch {
        toast.success("Group created", { description: url });
      }
      navigate({ to: "/group/$id", params: { id: c.groupId } });
    } catch {
      toast.error("Couldn't create the group. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button id="invite-group" variant="outline" className="rounded-full"><UserPlus className="size-4" />Invite group</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={go}>
          <DialogHeader>
            <DialogTitle>Invite your group</DialogTitle>
            <DialogDescription>You'll be the organizer. Guests join from the link with just their name — no accounts.</DialogDescription>
          </DialogHeader>
          <Input className="my-4" autoFocus placeholder="Your name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <Button type="submit" variant="hero" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create invite link"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
