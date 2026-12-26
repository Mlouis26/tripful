import type { PaymentNote } from "./payment-notes";
import type { BookingItem } from "./bookings";
// Group voting: pure helpers shared by the group page and tests.
import { guessLinkType, OVERLOAD_HOURS, placeActivity, plannedActivityIds, setPlanSlots, slotHours, slotKey, slots, tripDays, userStays, type TripState } from "./trip";
import type { PaymentRow, PaymentSettings } from "./payments";
import type { Activity } from "./trip";

export type GroupActivityView = {
  id: string; memberId: string; suggestedBy: string; name: string; category: string;
  costPerPerson: number | null; link: string | null; notes: string;
  durationHours?: number | null | undefined;
};
/** Poll / itinerary id for a guest-submitted activity. */
export const groupActivityRef = (id: string) => `u:${id}`;

export function toActivity(g: GroupActivityView): Activity {
  return {
    id: groupActivityRef(g.id), name: g.name, category: g.category, costPerPerson: g.costPerPerson ?? 0, costUnknown: g.costPerPerson == null,
    description: g.notes, notes: g.notes, website: g.link, linkType: guessLinkType(g.category), source: "group", suggestedBy: g.suggestedBy,
    ...(g.durationHours ? { durationHours: g.durationHours } : {}),
  };
}
/** Guest submissions join the trip's activities so the itinerary, locks and calculator treat them like any other. */
export function withGroupActivities(state: TripState, list: GroupActivityView[]): TripState {
  const own = state.suggestions.activities.filter((a) => a.source !== "group");
  return { ...state, suggestions: { ...state.suggestions, activities: [...own, ...list.map(toActivity)] } };
}
/** Guest submissions live in their own table, so they're dropped before the trip snapshot is saved. */
export function withoutGroupActivities(state: TripState): TripState {
  return { ...state, suggestions: { ...state.suggestions, activities: state.suggestions.activities.filter((a) => a.source !== "group") } };
}

export type Choice = "yes" | "maybe" | "no";
export type PollKind = "stay" | "flight" | "activity";
export type Counts = Record<Choice, number>;

export type PollView = {
  id: string;
  kind: PollKind;
  refId: string;
  label: string;
  deadline: string | null;
  anonymous: boolean;
  locked: boolean;
  /** An option the organizer did not pick when results were finalized. */
  notPicked?: boolean | undefined;
  counts: Counts;
  voters: { name: string; choice: Choice }[];
  myChoice: Choice | null;
};
export type MemberView = { id: string; name: string; isOrganizer: boolean; votedPollIds: string[]; origin: string | null; /** Marked "covered by the group" on the organizer's guest list. */ covered?: boolean | undefined };
export type GroupStatus = "draft" | "voting" | "finalized";
export type GroupView = {
  id: string; trip: TripState; me: MemberView | null; members: MemberView[]; polls: PollView[];
  status: GroupStatus;
  bookings?: BookingItem[] | undefined;
  /** "I've sent it" notes. Organizer: every waiting note; a guest: only their own newest one. */
  paymentNotes?: PaymentNote[] | undefined;
  /** Raw group plan used as the stale-review revision; present for the organizer only. */
  reviewSource?: TripState | undefined;
  paymentSettings: PaymentSettings;
  /** Organizer sees every payment; a guest sees only their own. */
  payments: PaymentRow[];
  collected: number;
  activities: GroupActivityView[];
  autoVoteActivities: boolean;
  /** False while the organizer has invited people but not built the plan yet. */
  planReady: boolean;
  /** The group is tied to an organizer's account, so it has a guest list. */
  hasOwner: boolean;
  /** Secret part of the invite link, sent only to people who have joined. Null on trips made before invite codes. */
  inviteKey?: string | null | undefined;
  /** Names the organizer listed that nobody has joined as yet. Names only, never numbers. */
  openNames: { id: string; name: string }[];
};

/** All that someone who has not joined may see: enough to recognise the invite and pick their name. */
export type InviteView = {
  id: string; destination: string; tripType: TripState["input"]["tripType"]; planReady: boolean;
  organizer: string | null; joined: number; openNames: { id: string; name: string }[];
  /** The link's invite code is missing or was replaced: nobody can join with it. */
  closed?: boolean | undefined;
};
/** What the group page loads: the plan, people, votes and money only when the caller proved they joined. */
export type GroupLoad = { invite: InviteView; group: GroupView | null };
export function inviteView(id: string, trip: TripState, planReady: boolean, members: { name: string; isOrganizer: boolean }[], openNames: { id: string; name: string }[]): InviteView {
  return {
    id, destination: trip.input.destination, tripType: trip.input.tripType, planReady,
    organizer: members.find((m) => m.isOrganizer)?.name ?? null, joined: members.length, openNames,
  };
}

export const INVITE_CLOSED = "This invite link no longer works. Ask the organizer for a new one.";
/** A group with an invite code lets someone join only with the current one; the organizer's removal of a joined guest replaces it. */
export function inviteOpen(current: string | null | undefined, given: string | null | undefined) {
  return !current || current === given;
}
/** What a holder of an out-of-date link sees: the trip's name and who invited them, nothing to pick or count. */
export function closedInvite(v: InviteView): InviteView {
  return { ...v, joined: 0, openNames: [], closed: true };
}
export function groupLink(origin: string, id: string, key?: string | null) {
  return `${origin}/group/${id}${key ? `?k=${encodeURIComponent(key)}` : ""}`;
}

/** Yes = 2 points, Maybe = 1, No = 0; ties broken by more Yes votes. */
export function score(c: Counts) {
  return c.yes * 2 + c.maybe;
}
export function rankPolls<T extends { counts: Counts }>(polls: T[]): T[] {
  return [...polls].sort((a, b) => score(b.counts) - score(a.counts) || b.counts.yes - a.counts.yes);
}

export function isClosed(deadline: string | null, now = Date.now()) {
  return !!deadline && Date.parse(deadline) <= now;
}

export function closesInLabel(deadline: string | null, now = Date.now()): string | null {
  if (!deadline) return null;
  const ms = Date.parse(deadline) - now;
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return "Voting closed";
  const days = Math.ceil(ms / 86400000);
  if (days > 1) return `Closes in ${days} days`;
  const hours = Math.ceil(ms / 3600000);
  return hours > 1 ? `Closes in ${hours} hours` : "Closes within the hour";
}

/** The thumbs-up on an activity card: a Yes vote in that activity's poll. */
export function activityLike(polls: Pick<PollView, "kind" | "refId" | "counts" | "myChoice" | "locked" | "notPicked" | "deadline">[], refId: string, now = Date.now()) {
  const p = polls.find((x) => x.kind === "activity" && x.refId === refId);
  return { count: p?.counts.yes ?? 0, mine: p?.myChoice === "yes", closed: !!p && (p.locked || p.notPicked || isClosed(p.deadline, now)) };
}

/** Guests who still have an open poll to vote on. */
export function pendingVoters(members: MemberView[], polls: PollView[], now = Date.now()): MemberView[] {
  const open = polls.filter((p) => !p.locked && !p.notPicked && !isClosed(p.deadline, now)).map((p) => p.id);
  if (!open.length) return [];
  return members.filter((m) => open.some((id) => !m.votedPollIds.includes(id)));
}

export function reminderMessage(names: string[], destination: string, url: string) {
  const who = names.length ? `Hey ${names.join(", ")}!` : "Hey everyone!";
  return `${who} We're voting on the ${destination} trip — stays, flights and activities. Tap to add your Yes / Maybe / No: ${url}`;
}

/** Locked stays become the counted stay; locked activities are budgeted and placed on the itinerary. */
export function applyLocks(state: TripState, polls: Pick<PollView, "kind" | "refId" | "locked">[]): TripState {
  const locked = polls.filter((p) => p.locked);
  let next: TripState = { ...state };
  for (const p of locked.filter((p) => p.kind === "stay")) {
    const stay = userStays(state.suggestions.stays).find((s) => s.id === p.refId);
    if (!stay) continue;
    next = { ...next, selectedStayId: stay.id };
  }
  const days = tripDays(state.input);
  for (const p of locked.filter((p) => p.kind === "activity")) {
    const act = state.suggestions.activities.find((a) => a.id === p.refId);
    if (!act || plannedActivityIds(next).includes(act.id)) continue;
    const it = next.itinerary ?? {};
    // Slots covered by a set plan are never filled automatically.
    const covered = setPlanSlots(state.input);
    const all = days.flatMap((_, d) => slots.map((s) => slotKey(d, s.id)));
    const keys = all.filter((k) => !covered[k]);
    if (!keys.length) continue;
    const key =
      keys.find((k) => slotHours(it[k] ?? [], state.suggestions.activities) + (act.durationHours ?? 0) <= OVERLOAD_HOURS) ??
      keys[keys.length - 1] ?? slotKey(0, "evening");
    next = { ...next, itinerary: placeActivity(it, act.id, key) };
  }
  return next;
}
