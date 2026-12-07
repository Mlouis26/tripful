import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTripAutosave } from "./use-trip-autosave";
import type { DraftSnapshot } from "@/lib/persistence";

const mocks = vi.hoisted(() => ({ guest: vi.fn(async (_input: unknown) => "id"), owned: vi.fn(async (_input: unknown) => "id"), claim: vi.fn(async (_input: unknown) => true) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/TripAuth", () => ({ useTripAuth: () => ({ user: null }) }));
vi.mock("@/lib/persistence.functions", () => ({ saveGuestDraft: mocks.guest, saveOwnedDraft: mocks.owned, claimGuestTrips: mocks.claim }));
const snapshot: DraftSnapshot = { form: { destination: "Austin", checkIn: "2027-01-12", checkOut: "2027-01-17", people: "6", vibe: "", budget: 1000, tripType: "group", lodging: "both", pace: "Balanced", groupVibe: "Chill" }, step: 1, flexible: true, interests: [], customInterest: "", origins: [], departDate: null, returnDate: null, trip: null };
describe("debounced trip autosave", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });
  it("waits 1000ms and combines rapid edits into the latest snapshot", async () => {
    const { rerender, result, unmount } = renderHook(({ value }) => useTripAutosave(value, true, null), { initialProps: { value: snapshot } });
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(mocks.guest).not.toHaveBeenCalled();
    const changed = { ...snapshot, form: { ...snapshot.form, destination: "Chicago" } };
    rerender({ value: changed });
    await act(async () => { await vi.advanceTimersByTimeAsync(999); });
    expect(mocks.guest).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(mocks.guest).toHaveBeenCalledTimes(1);
    expect(mocks.guest.mock.calls[0]?.[0]).toMatchObject({ data: { snapshot: changed } });
    expect(result.current.status).toBe("saved");
    unmount();
  });
});