import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GuestListPanel } from "@/components/GuestListPanel";
import { useTripAuth } from "@/components/TripAuth";
import { activeTripId } from "@/lib/persistence";
import { withoutGroupActivities } from "@/lib/group";
import type { TripState } from "@/lib/trip";

/** Opens the trip's guest list. A trip has one group: this never makes a second one. */
export function InviteGroup({ state, onCreated, saveTrip }: {
  state: TripState; onCreated?: (() => void) | undefined;
  /** Saves the trip and returns its id, so the group can be tied to it. */
  saveTrip?: (() => Promise<string | null>) | undefined;
}) {
  const auth = useTripAuth();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button id="invite-group" variant="outline" className="rounded-full"><UserPlus className="size-4" />Invite group</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invite your group</DialogTitle>
          <DialogDescription>You'll be the organizer. Guests join from the link with just their name, no accounts.</DialogDescription>
        </DialogHeader>
        {auth.user ? (
          <GuestListPanel
            destination={state.input.destination}
            source={{
              kind: "trip", planReady: true,
              currentTripId: activeTripId,
              saveTrip: saveTrip ?? (async () => activeTripId()),
              trip: () => withoutGroupActivities(state) as unknown as Record<string, unknown>,
            }}
            onChange={(info) => { if (info.groupId) onCreated?.(); }}
          />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Sign in to invite your group. Your guest list and any phone numbers stay private to your account.</p>
            <Button asChild variant="hero" className="h-12 w-full"><Link to="/auth">Sign in</Link></Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
