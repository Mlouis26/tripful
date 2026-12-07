import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useTripAuth } from "@/components/TripAuth";
import { AUTOSAVE_DELAY, guestToken, setActiveTripId, type DraftSnapshot } from "@/lib/persistence";
import { claimGuestTrips, saveGuestDraft, saveOwnedDraft } from "@/lib/persistence.functions";

export function useTripAutosave(snapshot: DraftSnapshot, enabled: boolean, initialId: string | null) {
  const { user } = useTripAuth();
  const saveGuest = useServerFn(saveGuestDraft);
  const saveOwned = useServerFn(saveOwnedDraft);
  const claim = useServerFn(claimGuestTrips);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const id = useRef<string | null>(initialId);
  useEffect(() => { if (initialId) id.current = initialId; }, [initialId]);
  const latest = useRef(snapshot);
  const identity = useRef(user);
  const lastSaved = useRef("");
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  latest.current = snapshot;
  identity.current = user;
  const persist = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const work = async () => {
      const value = latest.current;
      const signature = JSON.stringify(value);
      if (signature === lastSaved.current) return;
      const tripId = id.current ?? crypto.randomUUID();
      id.current = tripId;
      setActiveTripId(tripId);
      setStatus("saving");
      try {
        if (identity.current) {
          await claim({ data: { token: guestToken() } });
          await saveOwned({ data: { id: tripId, snapshot: value } });
        } else await saveGuest({ data: { id: tripId, token: guestToken(), snapshot: value } });
        lastSaved.current = signature;
        setStatus(JSON.stringify(latest.current) === signature ? "saved" : "saving");
      } catch (e) { setStatus("error"); throw e; }
    };
    const next = chain.current.catch(() => {}).then(work);
    chain.current = next;
    await next;
  }, [claim, saveOwned, saveGuest]);
  const signature = JSON.stringify(snapshot);
  useEffect(() => {
    if (!enabled) return;
    setStatus("saving");
    timer.current = setTimeout(() => { void persist().catch(() => {}); }, AUTOSAVE_DELAY);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [signature, enabled, user?.id, persist]);
  // Flush when leaving the planner; serialize behind any already-running write.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  useEffect(() => () => { if (enabledRef.current) void persist().catch(() => {}); }, [persist]);
  return { status, flush: persist };
}