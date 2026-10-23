// Mirrors the trip being planned into this browser tab (sessionStorage) so it survives
// a trip to the assistant and back. Nothing is written to the database and it clears
// when the tab closes.
import type { TripState } from "./trip";

const KEY = "tripful.trip.v1";

export function saveTripSnapshot(state: TripState) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // ignore: a trip too big to store just isn't mirrored
  }
}

export function loadTripSnapshot(): TripState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const s = parsed as TripState;
    return s?.input && s?.suggestions?.stays && s?.suggestions?.activities ? s : null;
  } catch {
    return null;
  }
}

export function clearTripSnapshot() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}
