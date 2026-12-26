import type { PaymentNote } from "./payment-notes";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { TripState } from "./trip";
import { hashToken as hash, newToken } from "./group-token";
import { cleanName, headcount, MAX_GUESTS, nameKey } from "./guests";
import { canGoFree, canRecordPaymentFor, HONOREE_ERROR, OWN_PAYMENT_ERROR, type PaymentMethod, type PaymentRow, type PaymentSettings } from "./payments";
import { closedInvite, INVITE_CLOSED, inviteOpen, inviteView, type Choice, type GroupActivityView, type GroupLoad, type GroupStatus, type GroupView, type MemberView, type PollKind, type PollView } from "./group";
import { groupCredentials, type GroupCredentials } from "./group-credentials";
import { groupAdmin as admin, verifyGroup as verify } from "./group-auth.server";

// No accounts: each guest gets a random token kept in their browser; only its hash is stored.
// All tables are server-only; every write checks the token here.
const creds = groupCredentials;
type Creds = GroupCredentials;
const name = z.string().trim().min(1).max(40);

async function assertVotingOpen(db: Awaited<ReturnType<typeof admin>>, groupId: string) {
  const { data: g } = await db.from("trip_groups").select("status").eq("id", groupId).maybeSingle();
  if (g?.status === "finalized") throw new Error("Voting is closed. Reopen the results first.");
}

async function addMember(groupId: string, n: string, isOrganizer: boolean) {
  const db = await admin();
  const token = newToken();
  const { data, error } = await db.from("group_members").insert({ group_id: groupId, name: n, token_hash: await hash(token), is_organizer: isOrganizer }).select("id").single();
  if (error) throw new Error("Couldn't join the trip.");
  return { groupId, memberId: data.id, token };
}

// Groups are created only by the signed-in organizer, through ensureTripGroup in guests.functions.ts.

const NAME_GONE = "That name was just taken. Pick another or add your own.";
export const joinGroup = createServerFn({ method: "POST" })
  .validator((d) => z.object({ groupId: z.string().uuid(), name: name.optional(), guestId: z.string().uuid().optional(), key: z.string().max(100).optional() }).refine((v) => v.name || v.guestId).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: g } = await db.from("trip_groups").select("id, owner_user_id, invite_key").eq("id", data.groupId).maybeSingle();
    if (!g) throw new Error("Trip not found.");
    // The group's address alone is not enough: joining needs the invite code the organizer currently hands out.
    if (!inviteOpen(g.invite_key, data.key)) throw new Error(INVITE_CLOSED);
    // Groups from before guest lists existed keep joining by a typed name only.
    if (!g.owner_user_id) {
      if (!data.name) throw new Error(NAME_GONE);
      return addMember(g.id, data.name, false);
    }
    // Never reads phone numbers: a joining guest only ever deals in names.
    const [{ data: list }, { data: org }] = await Promise.all([
      db.from("group_guests").select("id, name, member_id").eq("group_id", g.id),
      db.from("group_members").select("name").eq("group_id", g.id).eq("is_organizer", true).limit(1).maybeSingle(),
    ]);
    const guests = list ?? [];
    let target = data.guestId ? guests.find((x) => x.id === data.guestId && !x.member_id) : undefined;
    if (data.guestId && !target) throw new Error(NAME_GONE);
    if (!target && data.name) {
      const key = nameKey(data.name);
      const match = guests.find((x) => nameKey(x.name) === key);
      // Typing a name the organizer already listed claims that place instead of adding a second one.
      if (match && !match.member_id) target = match;
      else if (match || (org && nameKey(org.name) === key)) throw new Error("Someone already joined with that name. Add a last initial so we can tell you apart.");
    }
    if (target) {
      const c = await addMember(g.id, target.name, false);
      const { data: claimed } = await db.from("group_guests").update({ member_id: c.memberId }).eq("id", target.id).is("member_id", null).select("id");
      if (!claimed?.length) {
        await db.from("group_members").delete().eq("id", c.memberId);
        throw new Error(NAME_GONE);
      }
      return c;
    }
    if (guests.length >= MAX_GUESTS) throw new Error("This trip's guest list is full. Ask the organizer to make room.");
    const c = await addMember(g.id, cleanName(data.name ?? ""), false);
    const { error } = await db.from("group_guests").insert({ group_id: g.id, owner_user_id: g.owner_user_id, name: cleanName(data.name ?? ""), member_id: c.memberId });
    if (error) {
      await db.from("group_members").delete().eq("id", c.memberId);
      throw new Error("Couldn't join with that name. Try a different one.");
    }
    return c;
  });

export const getGroup = createServerFn({ method: "POST" })
  .validator((d) => z.object({ groupId: z.string().uuid(), memberId: z.string().uuid().optional(), token: z.string().max(100).optional(), key: z.string().max(100).optional() }).parse(d))
  .handler(async ({ data }): Promise<GroupLoad | null> => {
    const db = await admin();
    const { data: g } = await db.from("trip_groups").select("id, trip, payment_settings, auto_vote_activities, owner_user_id, plan_ready, status, invite_key").eq("id", data.groupId).maybeSingle();
    if (!g) return null;
    const [{ data: ms }, { data: gl }] = await Promise.all([
      db.from("group_members").select("id, name, is_organizer, token_hash, origin").eq("group_id", g.id).order("joined_at"),
      // Names and marks only. The phone column is never selected here, so it cannot reach a guest's browser.
      db.from("group_guests").select("id, name, covered, member_id").eq("group_id", g.id).order("created_at"),
    ]);
    const guests = gl ?? [];
    const openNames = guests.filter((x) => !x.member_id).map((x) => ({ id: x.id, name: x.name }));
    const invite = inviteView(g.id, g.trip as unknown as TripState, g.plan_ready, (ms ?? []).map((m) => ({ name: m.name, isOrganizer: m.is_organizer })), openNames);
    let meId: string | null = null;
    if (data.memberId && data.token) {
      const m = (ms ?? []).find((x) => x.id === data.memberId);
      if (m && m.token_hash === (await hash(data.token))) meId = m.id;
    }
    // The link alone only shows the invite. The plan, who joined, votes and money need a current member's pass,
    // so someone the organizer removed (or anyone who merely has the link) stops seeing them.
    if (!meId) return { invite: inviteOpen(g.invite_key, data.key) ? invite : closedInvite(invite), group: null };
    const [{ data: ps }, { data: pays }, { data: acts }, { data: bookings, error: bookingError }] = await Promise.all([
      db.from("poll_items").select("*").eq("group_id", g.id).order("created_at"),
      db.from("payments").select("*").eq("group_id", g.id).order("received_at"),
      db.from("group_activities").select("*").eq("group_id", g.id).order("created_at"),
      db.from("booking_items").select("kind, ref_id, status, booked_by_member_id, book_by, price_per_person, price_approved, updated_at").eq("group_id", g.id).order("ref_id"),
    ]);
    if (bookingError) throw new Error("Couldn't load bookings.");
    const pollIds = (ps ?? []).map((p) => p.id);
    const { data: vs } = pollIds.length
      ? await db.from("poll_votes").select("poll_item_id, member_id, choice").in("poll_item_id", pollIds)
      : { data: [] as { poll_item_id: string; member_id: string; choice: string }[] };
    const members: MemberView[] = (ms ?? []).map((m) => ({
      id: m.id, name: m.name, isOrganizer: m.is_organizer, origin: m.origin,
      covered: guests.some((x) => x.member_id === m.id && x.covered),
      votedPollIds: (vs ?? []).filter((v) => v.member_id === m.id).map((v) => v.poll_item_id),
    }));
    const polls: PollView[] = (ps ?? []).map((p) => {
      const mine = (vs ?? []).filter((v) => v.poll_item_id === p.id);
      const counts = { yes: 0, maybe: 0, no: 0 };
      mine.forEach((v) => counts[v.choice as Choice]++);
      return {
        id: p.id, kind: p.kind as PollKind, refId: p.ref_id, label: p.label, deadline: p.deadline, anonymous: p.anonymous, locked: p.locked, notPicked: p.not_picked,
        counts,
        voters: p.anonymous ? [] : mine.map((v) => ({ name: members.find((m) => m.id === v.member_id)?.name ?? "Guest", choice: v.choice as Choice })),
        myChoice: (mine.find((v) => v.member_id === meId)?.choice as Choice | undefined) ?? null,
      };
    });
    const meRow = (ms ?? []).find((m) => m.id === meId);
    const allPays: PaymentRow[] = (pays ?? []).map((p) => ({
      id: p.id, memberId: p.member_id, amount: Number(p.amount), method: p.method as PaymentMethod, note: p.note,
      owedAtRecord: Number(p.owed_at_record), receivedAt: p.received_at,
    }));
    // With a guest list, the headcount and who is covered come from the list, not from a typed number.
    const stored = g.trip as unknown as TripState;
    const { covered: _old, ...bare } = stored;
    const trip: TripState = !g.owner_user_id ? stored : guests.length
      ? { ...bare, input: { ...stored.input, people: headcount(guests) }, covered: guests.filter((x) => x.covered).length }
      : bare;
    // "I've sent it" notes: the organizer gets every waiting one, a guest only their own newest.
    const noteQuery = db.from("payment_notes").select("id, member_id, amount, note, status, created_at").eq("group_id", g.id);
    const { data: noteRows, error: noteError } = meRow?.is_organizer
      ? await noteQuery.eq("status", "pending").order("created_at")
      : await noteQuery.eq("member_id", meId).order("created_at", { ascending: false }).limit(1);
    if (noteError) throw new Error("Couldn't load payment notes.");
    const paymentNotes: PaymentNote[] = (noteRows ?? [])
      .filter((n) => n.status === "pending" || n.status === "declined")
      .map((n) => ({ id: n.id, memberId: n.member_id, amount: Number(n.amount), note: n.note, status: n.status as PaymentNote["status"], createdAt: n.created_at }));
    const group: GroupView = {
      paymentNotes,
      status: g.status as GroupStatus,
      bookings: (bookings ?? []).map((b) => ({ kind: b.kind as "stay" | "activity", refId: b.ref_id, status: b.status as "not_booked" | "booked", bookedByMemberId: b.booked_by_member_id, bookBy: b.book_by, priceApproved: b.price_approved, updatedAt: b.updated_at, pricePerPerson: b.price_per_person == null ? null : Number(b.price_per_person) })),
      ...(meRow?.is_organizer ? { reviewSource: stored } : {}),
      planReady: g.plan_ready, hasOwner: !!g.owner_user_id, inviteKey: g.invite_key,
      openNames,
      id: g.id, trip, me: members.find((m) => m.id === meId) ?? null, members, polls,
      paymentSettings: (g.payment_settings ?? {}) as PaymentSettings,
      payments: meRow?.is_organizer ? allPays : allPays.filter((p) => p.memberId === meId),
      collected: allPays.reduce((s, p) => s + p.amount, 0),
      autoVoteActivities: g.auto_vote_activities,
      activities: (acts ?? []).map((a): GroupActivityView => ({
        id: a.id, memberId: a.member_id, suggestedBy: members.find((m) => m.id === a.member_id)?.name ?? "Guest",
        name: a.name, category: a.category, costPerPerson: a.cost_per_person == null ? null : Number(a.cost_per_person), link: a.link, notes: a.notes,
        durationHours: a.duration_hours == null ? null : Number(a.duration_hours),
      })),
    };
    return { invite, group };
  });

export const addPoll = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ kind: z.enum(["stay", "flight", "activity"]), refId: z.string().min(1).max(200), label: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    await assertVotingOpen(db, data.groupId);
    const { error } = await db.from("poll_items").upsert({ group_id: data.groupId, kind: data.kind, ref_id: data.refId, label: data.label }, { onConflict: "group_id,kind,ref_id", ignoreDuplicates: true });
    if (error) throw new Error("Couldn't add to the vote.");
    return { ok: true };
  });

export const updatePoll = createServerFn({ method: "POST" })
  .validator((d) =>
    creds.extend({
      pollId: z.string().uuid(),
      deadline: z.string().datetime().nullable().optional(),
      anonymous: z.boolean().optional(),
      locked: z.boolean().optional(),
      remove: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    await assertVotingOpen(db, data.groupId);
    const q = db.from("poll_items");
    if (data.remove) {
      await q.delete().eq("id", data.pollId).eq("group_id", data.groupId);
      return { ok: true };
    }
    const patch: { deadline?: string | null; anonymous?: boolean; locked?: boolean } = {};
    if (data.deadline !== undefined) patch.deadline = data.deadline;
    if (data.anonymous !== undefined) patch.anonymous = data.anonymous;
    if (data.locked !== undefined) patch.locked = data.locked;
    const { error } = await q.update(patch).eq("id", data.pollId).eq("group_id", data.groupId);
    if (error) throw new Error("Couldn't update the poll.");
    return { ok: true };
  });

export const castVote = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ pollId: z.string().uuid(), choice: z.enum(["yes", "maybe", "no"]) }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data);
    const { error } = await db.rpc("cast_group_vote", { p_group_id: data.groupId, p_poll_id: data.pollId, p_member_id: data.memberId, p_choice: data.choice });
    if (error) throw new Error(error.message || "Couldn't save your vote.");
    return { ok: true };
  });

/** Thumbs-up from an activity card: any member can start the vote on an activity that is really on the trip. */
export const likeActivity = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ refId: z.string().min(1).max(200), on: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data);
    // The label always comes from the stored trip, never from the caller.
    let label: string | null = null;
    const own = /^u:(.+)$/.exec(data.refId)?.[1];
    if (own) {
      if (!z.string().uuid().safeParse(own).success) throw new Error("That activity is no longer on the trip.");
      const { data: a } = await db.from("group_activities").select("name").eq("id", own).eq("group_id", data.groupId).maybeSingle();
      label = a?.name ?? null;
    } else {
      const { data: g } = await db.from("trip_groups").select("trip").eq("id", data.groupId).maybeSingle();
      const list = (g?.trip as { suggestions?: { activities?: unknown } } | null)?.suggestions?.activities;
      const a = Array.isArray(list) ? (list as { id?: unknown; name?: unknown }[]).find((x) => x?.id === data.refId) : undefined;
      label = typeof a?.name === "string" && a.name.trim() ? a.name.slice(0, 200) : null;
    }
    if (!label) throw new Error("That activity is no longer on the trip.");
    const { error } = await db.rpc("set_activity_vote", { p_group_id: data.groupId, p_member_id: data.memberId, p_ref_id: data.refId, p_label: label, p_on: data.on });
    if (error) throw new Error(error.message || "Couldn't save your vote.");
    return { ok: true };
  });

// ---- Organizer-only: trip edits, payment settings, recording payments ----

export const updateGroupTrip = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ trip: z.record(z.string(), z.unknown()) }).parse(d))
  .handler(async ({ data }) => {
    if (JSON.stringify(data.trip).length > 200000) throw new Error("Trip is too large.");
    const db = await verify(data, true);
    await assertVotingOpen(db, data.groupId);
    const { data: saved, error } = await db.from("trip_groups").update({ trip: data.trip as never }).eq("id", data.groupId).neq("status", "finalized").select("id").maybeSingle();
    if (error) throw new Error("Couldn't save the trip.");
    if (!saved) throw new Error("Voting is closed. Reopen the results first.");
    return { ok: true };
  });

const handle = z.string().trim().max(60).optional();
export const savePaymentSettings = createServerFn({ method: "POST" })
  .validator((d) =>
    creds.extend({
      settings: z.object({
        flightSplit: z.enum(["even", "own"]).optional(),
        fares: z.record(z.string().max(100), z.number().min(0).max(100000)).optional(),
        milestones: z.array(z.object({ id: z.string().max(40), label: z.string().trim().min(1).max(60), percent: z.number().min(0).max(100), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).max(10).optional(),
        honoreeId: z.string().uuid().nullable().optional(),
        venmo: handle, cashapp: handle, zelle: handle,
      }),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    if (data.settings.honoreeId) {
      const { data: ms } = await db.from("group_members").select("id, is_organizer").eq("group_id", data.groupId);
      if (!canGoFree(data.settings.honoreeId, (ms ?? []).map((m) => ({ id: m.id, isOrganizer: m.is_organizer })))) throw new Error(HONOREE_ERROR);
    }
    const { error } = await db.from("trip_groups").update({ payment_settings: data.settings as never }).eq("id", data.groupId);
    if (error) throw new Error("Couldn't save payment settings.");
    return { ok: true };
  });

export const setMemberOrigin = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ targetId: z.string().uuid(), origin: z.string().max(100).nullable() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    await db.from("group_members").update({ origin: data.origin }).eq("id", data.targetId).eq("group_id", data.groupId);
    return { ok: true };
  });

export const recordPayment = createServerFn({ method: "POST" })
  .validator((d) =>
    creds.extend({
      targetId: z.string().uuid(),
      amount: z.number().positive().max(1000000),
      method: z.enum(["venmo", "zelle", "cashapp", "cash", "other"]),
      note: z.string().trim().max(200).default(""),
      owedAtRecord: z.number().min(0).max(10000000),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    const { data: m } = await db.from("group_members").select("id, is_organizer").eq("id", data.targetId).eq("group_id", data.groupId).maybeSingle();
    if (!m) throw new Error("Guest not found.");
    if (!canRecordPaymentFor({ isOrganizer: m.is_organizer })) throw new Error(OWN_PAYMENT_ERROR);
    const { error } = await db.from("payments").insert({
      group_id: data.groupId, member_id: data.targetId, amount: data.amount, method: data.method, note: data.note, owed_at_record: data.owedAtRecord,
    });
    if (error) throw new Error("Couldn't record the payment.");
    return { ok: true };
  });

export const deletePayment = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ paymentId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    await db.from("payments").delete().eq("id", data.paymentId).eq("group_id", data.groupId);
    return { ok: true };
  });

// ---- Guest-submitted activities: anyone in the group adds; author or organizer edits/removes ----

const activityFields = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(40).default("Other"),
  durationHours: z.number().positive().max(72).nullable().default(null),
  costPerPerson: z.number().min(0).max(100000).nullable(),
  link: z.string().trim().max(500).url().refine((u) => /^https?:\/\//i.test(u), "Use a web link").nullable(),
  notes: z.string().trim().max(500),
});

async function canEditActivity(db: Awaited<ReturnType<typeof admin>>, c: Creds, activityId: string) {
  const [{ data: a }, { data: me }] = await Promise.all([
    db.from("group_activities").select("id, member_id").eq("id", activityId).eq("group_id", c.groupId).maybeSingle(),
    db.from("group_members").select("is_organizer").eq("id", c.memberId).maybeSingle(),
  ]);
  if (!a) throw new Error("Activity not found.");
  if (a.member_id !== c.memberId && !me?.is_organizer) throw new Error("You can only change your own suggestions.");
}

export const addGroupActivity = createServerFn({ method: "POST" })
  .validator((d) => creds.merge(activityFields).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data);
    await assertVotingOpen(db, data.groupId);
    const { count } = await db.from("group_activities").select("id", { count: "exact", head: true }).eq("group_id", data.groupId);
    if ((count ?? 0) >= 100) throw new Error("This trip already has lots of suggestions.");
    const { data: row, error } = await db.from("group_activities").insert({
      group_id: data.groupId, member_id: data.memberId, name: data.name, category: data.category,
      cost_per_person: data.costPerPerson, link: data.link, notes: data.notes, duration_hours: data.durationHours,
    }).select("id").single();
    if (error) throw new Error("Couldn't add the activity.");
    const { data: g } = await db.from("trip_groups").select("auto_vote_activities").eq("id", data.groupId).single();
    if (g?.auto_vote_activities) {
      await db.from("poll_items").upsert({ group_id: data.groupId, kind: "activity", ref_id: `u:${row.id}`, label: data.name }, { onConflict: "group_id,kind,ref_id", ignoreDuplicates: true });
    }
    return { ok: true, voted: !!g?.auto_vote_activities };
  });

export const updateGroupActivity = createServerFn({ method: "POST" })
  .validator((d) => creds.merge(activityFields).extend({ activityId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data);
    await assertVotingOpen(db, data.groupId);
    await canEditActivity(db, data, data.activityId);
    const { error } = await db.from("group_activities").update({
      name: data.name, category: data.category, cost_per_person: data.costPerPerson, link: data.link, notes: data.notes, duration_hours: data.durationHours, updated_at: new Date().toISOString(),
    }).eq("id", data.activityId);
    if (error) throw new Error("Couldn't save the activity.");
    await db.from("poll_items").update({ label: data.name }).eq("group_id", data.groupId).eq("kind", "activity").eq("ref_id", `u:${data.activityId}`);
    return { ok: true };
  });

export const deleteGroupActivity = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ activityId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data);
    await assertVotingOpen(db, data.groupId);
    await canEditActivity(db, data, data.activityId);
    await db.from("poll_items").delete().eq("group_id", data.groupId).eq("kind", "activity").eq("ref_id", `u:${data.activityId}`);
    await db.from("group_activities").delete().eq("id", data.activityId);
    return { ok: true };
  });

export const setAutoVoteActivities = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ on: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data, true);
    await assertVotingOpen(db, data.groupId);
    await db.from("trip_groups").update({ auto_vote_activities: data.on }).eq("id", data.groupId);
    return { ok: true };
  });
