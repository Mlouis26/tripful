import { flightRows } from "./flights";
import { applyLocks, rankPolls, score, type Counts, type PollView } from "./group";
import { plannedActivityIds, userStays, type TripState } from "./trip";

export type ResultPoll = Pick<PollView, "id" | "kind" | "refId" | "label" | "locked" | "notPicked">;
export type CountedPoll = ResultPoll & { counts: Counts };
export type ExpectedPoll = { id: string; kind: PollView["kind"]; refId: string; locked: boolean; notPicked: boolean };
export type ResultProjection = { ok: true; trip: TripState } | { ok: false; error: string };

/** The exact poll state a review was opened against, used to reject stale confirmations. */
export function pollRevision(polls: Array<Pick<ResultPoll, "id" | "kind" | "refId" | "locked" | "notPicked">>): ExpectedPoll[] {
  return polls.map((p) => ({ id: p.id, kind: p.kind, refId: p.refId, locked: p.locked, notPicked: p.notPicked ?? false })).sort((a, b) => a.id.localeCompare(b.id));
}

export function flightPollCity(input: TripState["input"], refId: string): string | null {
  return flightRows(input).find((r) => r.optionId === refId)?.city ?? null;
}

export function flightPollGroups(input: TripState["input"], polls: CountedPoll[]): { city: string; polls: CountedPoll[] }[] {
  const groups = new Map<string, CountedPoll[]>();
  for (const p of polls.filter((x) => x.kind === "flight")) {
    const city = flightPollCity(input, p.refId);
    if (!city) continue;
    groups.set(city, [...(groups.get(city) ?? []), p]);
  }
  return [...groups.entries()].map(([city, list]) => ({ city, polls: list }));
}

function tied(a: CountedPoll, b: CountedPoll) {
  return score(a.counts) === score(b.counts) && a.counts.yes === b.counts.yes;
}

/** Default review choices: one stay, one flight per departure city, and activities with Yes from at least half of everyone invited. */
export function defaultResultPicks(trip: TripState, polls: CountedPoll[], people: number): { selectedPollIds: string[]; ties: string[] } {
  const selected: string[] = [];
  const ties: string[] = [];
  const stays = rankPolls(polls.filter((p) => p.kind === "stay"));
  const topStay = stays[0];
  if (topStay) {
    if (stays[1] && tied(topStay, stays[1])) ties.push("stay");
    else selected.push(topStay.id);
  }
  const threshold = Math.ceil(Math.max(1, Math.floor(people || 1)) / 2);
  for (const p of polls.filter((x) => x.kind === "activity" && x.counts.yes >= threshold)) selected.push(p.id);
  for (const group of flightPollGroups(trip.input, polls)) {
    const ranked = rankPolls(group.polls);
    const top = ranked[0];
    if (!top) continue;
    if (ranked[1] && tied(top, ranked[1])) ties.push(`flight:${group.city}`);
    else selected.push(top.id);
  }
  return { selectedPollIds: selected, ties };
}

export function validateResultSelection(trip: TripState, polls: ResultPoll[], selectedIds: string[]): string | null {
  const byId = new Map(polls.map((p) => [p.id, p]));
  if (new Set(selectedIds).size !== selectedIds.length) return "Choose each option only once.";
  for (const id of selectedIds) if (!byId.has(id)) return "One of the selected options is no longer available. Refresh and try again.";
  const chosen = polls.filter((p) => selectedIds.includes(p.id));
  const stays = polls.filter((p) => p.kind === "stay");
  const chosenStays = chosen.filter((p) => p.kind === "stay");
  if (stays.length > 0 && chosenStays.length !== 1) return "Choose exactly one place to stay.";
  if (chosenStays.some((p) => !userStays(trip.suggestions.stays).some((s) => s.id === p.refId))) return "That stay is no longer on the trip.";
  const chosenFlights = chosen.filter((p) => p.kind === "flight");
  if (chosenFlights.some((p) => !flightPollCity(trip.input, p.refId))) return "A selected flight is no longer on the trip.";
  for (const group of flightPollGroups(trip.input, polls as CountedPoll[])) {
    const count = group.polls.filter((p) => selectedIds.includes(p.id)).length;
    if (count !== 1) return `Choose exactly one flight option from ${group.city}.`;
  }
  for (const p of chosen.filter((x) => x.kind === "activity")) {
    if (!trip.suggestions.activities.some((a) => a.id === p.refId)) return `${p.label} is no longer on the trip.`;
  }
  return null;
}

/** Project the chosen polls into the plan used by both the live estimate and the server write. */
export function projectResults(trip: TripState, polls: ResultPoll[], selectedIds: string[]): ResultProjection {
  const invalid = validateResultSelection(trip, polls, selectedIds);
  if (invalid) return { ok: false, error: invalid };
  const chosen = polls.filter((p) => selectedIds.includes(p.id));
  const activityRefs = new Set(polls.filter((p) => p.kind === "activity").map((p) => p.refId));
  const chosenActivityRefs = new Set(chosen.filter((p) => p.kind === "activity").map((p) => p.refId));
  const flightRefs = new Set(polls.filter((p) => p.kind === "flight").map((p) => p.refId));
  const chosenFlightRefs = new Set(chosen.filter((p) => p.kind === "flight").map((p) => p.refId));
  const itinerary = Object.fromEntries(Object.entries(trip.itinerary ?? {}).map(([key, ids]) => [key, ids.filter((id) => !activityRefs.has(id) || chosenActivityRefs.has(id))]));
  let next: TripState = {
    ...trip,
    selectedActivityIds: trip.selectedActivityIds.filter((id) => !activityRefs.has(id) || chosenActivityRefs.has(id)),
    selectedFlights: [...new Set([...(trip.selectedFlights ?? []).filter((id) => !flightRefs.has(id) || chosenFlightRefs.has(id)), ...chosenFlightRefs])],
    itinerary,
  };
  next = applyLocks(next, chosen.map((p) => ({ ...p, locked: true })));
  const missing = chosen.filter((p) => p.kind === "activity" && !plannedActivityIds(next).includes(p.refId));
  if (missing.length) return { ok: false, error: `${missing[0]?.label ?? "An activity"} could not be placed without overlapping a set plan. Leave it unpicked or change the itinerary first.` };
  return { ok: true, trip: next };
}
