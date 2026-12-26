import { describe, expect, it } from "vitest";
import { closedInvite, groupLink, inviteOpen, inviteView, applyLocks, closesInLabel, pendingVoters, rankPolls, type MemberView, type PollView } from "./group";
import { calcTotals, defaultExtras, plannedActivityIds, type TripState } from "./trip";

const trip: TripState = {
  input: { destination: "Austin, TX", checkIn: "2026-11-01", checkOut: "2026-11-03", people: 4, vibe: "" },
  suggestions: {
    stays: [{ id: "h1", source: "user", name: "H", nightlyPrice: 200 }],
    activities: [{ id: "a1", name: "BBQ", category: "Food", costPerPerson: 50, description: "", durationHours: 2 }],
  },
  selectedStayId: null, selectedActivityIds: [], extras: defaultExtras, groomFree: false,
};
const poll = (id: string, yes: number, maybe: number, extra: Partial<PollView> = {}): PollView => ({
  id, kind: "activity", refId: id, label: id, deadline: null, anonymous: false, locked: false,
  counts: { yes, maybe, no: 0 }, voters: [], myChoice: null, ...extra,
});

describe("group voting", () => {
  it("ranks Yes as 2 points and Maybe as 1", () => {
    expect(rankPolls([poll("a", 1, 0), poll("b", 0, 3), poll("c", 2, 0)]).map((p) => p.id)).toEqual(["c", "b", "a"]);
  });
  it("breaks ties with more Yes votes", () => {
    expect(rankPolls([poll("a", 0, 2), poll("b", 1, 0)]).map((p) => p.id)).toEqual(["b", "a"]);
  });
  it("labels the deadline in days", () => {
    const now = Date.parse("2026-10-24T12:00:00Z");
    expect(closesInLabel("2026-10-27T12:00:00Z", now)).toBe("Closes in 3 days");
    expect(closesInLabel("2026-10-24T11:00:00Z", now)).toBe("Voting closed");
  });
  it("lists guests who haven't voted on open polls", () => {
    const members: MemberView[] = [
      { id: "m1", name: "Ana", isOrganizer: true, votedPollIds: ["p"], origin: null },
      { id: "m2", name: "Ben", isOrganizer: false, votedPollIds: [], origin: null },
    ];
    expect(pendingVoters(members, [poll("p", 1, 0)]).map((m) => m.name)).toEqual(["Ben"]);
    expect(pendingVoters(members, [poll("p", 1, 0, { locked: true })])).toEqual([]);
  });
  it("locked stay and activity flow into totals and itinerary", () => {
    const s = applyLocks(trip, [{ kind: "stay", refId: "h1", locked: true }, { kind: "activity", refId: "a1", locked: true }]);
    expect(s.selectedStayId).toBe("h1");
    expect(plannedActivityIds(s)).toEqual(["a1"]);
    const t = calcTotals(s);
    expect(t.lodging).toBe(400);
    expect(t.activities).toBe(200);
  });
});

describe("locked picks and set plans", () => {
  it("never auto-places a locked activity in a slot covered by a set plan", () => {
    const state: TripState = {
      input: { destination: "Austin, TX", checkIn: "2027-01-13", checkOut: "2027-01-14", people: 4, vibe: "", setPlans: [{ id: "p", name: "Festival", day: "2027-01-13", start: "08:00", end: "16:00" }] },
      suggestions: { stays: [], activities: [{ id: "a1", name: "Tacos", category: "Food", costPerPerson: 10, description: "", durationHours: 1 }] },
      selectedStayId: null, selectedActivityIds: [], extras: { foodPerPersonPerDay: 0, drinksPerPersonPerDay: 0, transportPerPerson: 0 }, groomFree: false,
    };
    expect(applyLocks(state, [{ kind: "activity", refId: "a1", locked: true }]).itinerary).toEqual({ "0:evening": ["a1"] });
  });
});

describe("invite shown before joining", () => {
  it("carries only the destination, organizer, a joined count and the unclaimed names", () => {
    const trip = { input: { destination: "Austin, TX", tripType: "group", people: 6 }, suggestions: { activities: [{ id: "a1" }] } } as unknown as TripState;
    const v = inviteView("g1", trip, true, [{ name: "Sam", isOrganizer: true }, { name: "Jo", isOrganizer: false }], [{ id: "x", name: "Lee" }]);
    expect(v).toEqual({ id: "g1", destination: "Austin, TX", tripType: "group", planReady: true, organizer: "Sam", joined: 2, openNames: [{ id: "x", name: "Lee" }] });
    expect(JSON.stringify(v)).not.toContain("Jo");
    expect(JSON.stringify(v)).not.toContain("a1");
  });
});

describe("invite code", () => {
  it("lets someone join only with the current code once a trip has one", () => {
    expect(inviteOpen("new", "new")).toBe(true);
    expect(inviteOpen("new", "old")).toBe(false);
    expect(inviteOpen("new", undefined)).toBe(false);
  });
  it("keeps links working for trips made before invite codes", () => {
    expect(inviteOpen(null, undefined)).toBe(true);
  });
  it("shows nothing to pick or count on an out-of-date link", () => {
    const trip = { input: { destination: "Austin, TX", tripType: "group", people: 6 } } as unknown as TripState;
    const v = closedInvite(inviteView("g1", trip, true, [{ name: "Sam", isOrganizer: true }, { name: "Jo", isOrganizer: false }], [{ id: "x", name: "Lee" }]));
    expect(v.closed).toBe(true);
    expect(v.openNames).toEqual([]);
    expect(v.joined).toBe(0);
    expect(JSON.stringify(v)).not.toContain("Lee");
  });
  it("puts the code in the invite link", () => {
    expect(groupLink("https://tripful.lovable.app", "abc", "k1")).toBe("https://tripful.lovable.app/group/abc?k=k1");
    expect(groupLink("https://tripful.lovable.app", "abc", null)).toBe("https://tripful.lovable.app/group/abc");
  });
});
