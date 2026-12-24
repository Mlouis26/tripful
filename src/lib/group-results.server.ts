import type { Json } from "@/integrations/supabase/types";
import { groupAdmin, verifyGroup } from "./group-auth.server";
import type { GroupCredentials } from "./group-credentials";
import { headcount } from "./guests";
import { pollRevision, projectResults, type ExpectedPoll, type ResultPoll } from "./group-results";
import { withoutGroupActivities, withGroupActivities, type GroupActivityView } from "./group";
import type { GroupStatus } from "./group";
import type { TripState } from "./trip";

const REVIEW_ERROR = "The plan or vote options changed while you were reviewing. Refresh and try again.";

function asTrip(value: unknown): TripState {
  return value as TripState;
}

function currentReviewTrip(stored: TripState, owner: string | null, guests: { covered: boolean }[]): TripState {
  const { covered: _old, ...bare } = stored;
  return owner && guests.length
    ? { ...bare, input: { ...stored.input, people: headcount(guests) }, covered: guests.filter((x) => x.covered).length }
    : owner ? bare : stored;
}

function resultPolls(rows: { id: string; kind: string; ref_id: string; label: string; locked: boolean; not_picked: boolean }[]): ResultPoll[] {
  return rows.map((p) => ({ id: p.id, kind: p.kind as ResultPoll["kind"], refId: p.ref_id, label: p.label, locked: p.locked, notPicked: p.not_picked }));
}

function groupActivities(rows: { id: string; member_id: string; name: string; category: string; cost_per_person: number | null; link: string | null; notes: string; duration_hours: number | null }[]): GroupActivityView[] {
  return rows.map((a) => ({ id: a.id, memberId: a.member_id, suggestedBy: "Guest", name: a.name, category: a.category, costPerPerson: a.cost_per_person == null ? null : Number(a.cost_per_person), link: a.link, notes: a.notes, durationHours: a.duration_hours == null ? null : Number(a.duration_hours) }));
}

export async function finalizeResults(data: GroupCredentials & { expectedTrip: Record<string, unknown>; expectedPolls: ExpectedPoll[]; selectedPollIds: string[] }) {
  const db = await verifyGroup(data, true);
  const { data: g, error: groupError } = await db.from("trip_groups").select("id, trip, owner_user_id, source_trip_id, plan_ready, status").eq("id", data.groupId).maybeSingle();
  if (groupError || !g) throw new Error("Trip not found.");
  if (!g.plan_ready) throw new Error("Build the trip plan before locking results.");
  if (g.status === "finalized") throw new Error("These results are already finalized.");
  const [{ data: pollRows, error: pollError }, { data: guestRows }, { data: activityRows }] = await Promise.all([
    db.from("poll_items").select("id, kind, ref_id, label, locked, not_picked").eq("group_id", data.groupId).order("id"),
    db.from("group_guests").select("covered").eq("group_id", data.groupId),
    db.from("group_activities").select("id, member_id, name, category, cost_per_person, link, notes, duration_hours").eq("group_id", data.groupId).order("created_at"),
  ]);
  if (pollError) throw new Error("Couldn't load the current vote.");
  const stored = asTrip(g.trip);
  const reviewTrip = currentReviewTrip(stored, g.owner_user_id, guestRows ?? []);
  const merged = withGroupActivities(reviewTrip, groupActivities(activityRows ?? []));
  const projected = projectResults(merged, resultPolls(pollRows ?? []), data.selectedPollIds);
  if (!projected.ok) throw new Error(projected.error);
  const finalTrip = withoutGroupActivities(projected.trip);
  const { error } = await db.rpc("finalize_group_results", {
    p_group_id: data.groupId,
    p_expected_trip: data.expectedTrip as unknown as Json,
    p_expected_polls: pollRevision(data.expectedPolls) as unknown as Json,
    p_final_trip: finalTrip as unknown as Json,
    p_selected_poll_ids: data.selectedPollIds,
  });
  if (error) throw new Error(error.message.includes("changed") || error.message.includes("available") ? REVIEW_ERROR : error.message || "Couldn't lock the results.");
  return { ok: true };
}

export async function reopenResults(data: GroupCredentials, status: "voting" | "draft" = "voting") {
  const db = await verifyGroup(data, true);
  const { data: g } = await db.from("trip_groups").select("status, results_review").eq("id", data.groupId).maybeSingle();
  // A status-only finalized group (no review snapshot) has nothing to restore, but can still reopen.
  const { error } = g?.status === "finalized" && !g.results_review
    ? await db.rpc("set_group_status", { p_group_id: data.groupId, p_status: status })
    : await db.rpc("reopen_group_results", { p_group_id: data.groupId, p_status: status });
  if (error) throw new Error(error.message || "Couldn't reopen voting.");
  return { ok: true };
}

export type LinkedStatusResult =
  | { kind: "none" }
  | { kind: "done"; groupId: string }
  | { kind: "review"; groupId: string }
  | { kind: "confirm"; groupId: string; hasPayments: boolean };

/** My trips uses the same review/reopen transitions as the group page, keyed by the signed-in owner. */
export async function changeLinkedTripStatus(userId: string, tripId: string, target: GroupStatus, confirmReopen: boolean): Promise<LinkedStatusResult> {
  const db = await groupAdmin();
  const { data: g, error } = await db.from("trip_groups").select("id, owner_user_id, plan_ready, status, results_review").eq("source_trip_id", tripId).maybeSingle();
  if (error) throw new Error("Couldn't check the trip group.");
  if (!g) return { kind: "none" };
  if (g.owner_user_id !== userId) throw new Error("This trip group isn't available to this account.");
  if (target === "finalized" && g.status !== "finalized") {
    if (!g.plan_ready) throw new Error("Build the trip plan before finalizing.");
    const { count } = await db.from("poll_items").select("id", { count: "exact", head: true }).eq("group_id", g.id);
    if ((count ?? 0) > 0) return { kind: "review", groupId: g.id };
  }
  if (g.status === "finalized" && target !== "finalized" && g.results_review) {
    if (!confirmReopen) {
      const { count } = await db.from("payments").select("id", { count: "exact", head: true }).eq("group_id", g.id);
      return { kind: "confirm", groupId: g.id, hasPayments: (count ?? 0) > 0 };
    }
    const { error: reopenError } = await db.rpc("reopen_group_results", { p_group_id: g.id, p_status: target });
    if (reopenError) throw new Error(reopenError.message || "Couldn't reopen voting.");
    return { kind: "done", groupId: g.id };
  }
  const { error: statusError } = await db.rpc("set_group_status", { p_group_id: g.id, p_status: target });
  if (statusError) throw new Error(statusError.message || "Couldn't update the trip status.");
  return { kind: "done", groupId: g.id };
}
