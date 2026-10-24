import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { TripState } from "./trip";
import type { Choice, GroupView, MemberView, PollKind, PollView } from "./group";

// No accounts: each guest gets a random token kept in their browser; only its hash is stored.
// All tables are server-only; every write checks the token here.
async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
async function hash(token: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const creds = z.object({ groupId: z.string().uuid(), memberId: z.string().uuid(), token: z.string().min(10).max(100) });
type Creds = z.infer<typeof creds>;

async function verify(c: Creds, organizer = false) {
  const db = await admin();
  const { data } = await db.from("group_members").select("id, token_hash, is_organizer").eq("id", c.memberId).eq("group_id", c.groupId).maybeSingle();
  if (!data || data.token_hash !== (await hash(c.token))) throw new Error("Please rejoin this trip.");
  if (organizer && !data.is_organizer) throw new Error("Only the organizer can do that.");
  return db;
}
const name = z.string().trim().min(1).max(40);

async function addMember(groupId: string, n: string, isOrganizer: boolean) {
  const db = await admin();
  const token = newToken();
  const { data, error } = await db.from("group_members").insert({ group_id: groupId, name: n, token_hash: await hash(token), is_organizer: isOrganizer }).select("id").single();
  if (error) throw new Error("Couldn't join the trip.");
  return { groupId, memberId: data.id, token };
}

export const createGroup = createServerFn({ method: "POST" })
  .validator((d) => z.object({ trip: z.record(z.string(), z.unknown()), name }).parse(d))
  .handler(async ({ data }) => {
    if (JSON.stringify(data.trip).length > 200000) throw new Error("Trip is too large.");
    const db = await admin();
    const { data: g, error } = await db.from("trip_groups").insert({ trip: data.trip as never }).select("id").single();
    if (error) throw new Error("Couldn't create the group.");
    return addMember(g.id, data.name, true);
  });

export const joinGroup = createServerFn({ method: "POST" })
  .validator((d) => z.object({ groupId: z.string().uuid(), name }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: g } = await db.from("trip_groups").select("id").eq("id", data.groupId).maybeSingle();
    if (!g) throw new Error("Trip not found.");
    return addMember(data.groupId, data.name, false);
  });

export const getGroup = createServerFn({ method: "POST" })
  .validator((d) => z.object({ groupId: z.string().uuid(), memberId: z.string().uuid().optional(), token: z.string().max(100).optional() }).parse(d))
  .handler(async ({ data }): Promise<GroupView | null> => {
    const db = await admin();
    const { data: g } = await db.from("trip_groups").select("id, trip").eq("id", data.groupId).maybeSingle();
    if (!g) return null;
    const [{ data: ms }, { data: ps }] = await Promise.all([
      db.from("group_members").select("id, name, is_organizer, token_hash").eq("group_id", g.id).order("joined_at"),
      db.from("poll_items").select("*").eq("group_id", g.id).order("created_at"),
    ]);
    const pollIds = (ps ?? []).map((p) => p.id);
    const { data: vs } = pollIds.length
      ? await db.from("poll_votes").select("poll_item_id, member_id, choice").in("poll_item_id", pollIds)
      : { data: [] as { poll_item_id: string; member_id: string; choice: string }[] };
    let meId: string | null = null;
    if (data.memberId && data.token) {
      const m = (ms ?? []).find((x) => x.id === data.memberId);
      if (m && m.token_hash === (await hash(data.token))) meId = m.id;
    }
    const members: MemberView[] = (ms ?? []).map((m) => ({
      id: m.id, name: m.name, isOrganizer: m.is_organizer,
      votedPollIds: (vs ?? []).filter((v) => v.member_id === m.id).map((v) => v.poll_item_id),
    }));
    const polls: PollView[] = (ps ?? []).map((p) => {
      const mine = (vs ?? []).filter((v) => v.poll_item_id === p.id);
      const counts = { yes: 0, maybe: 0, no: 0 };
      mine.forEach((v) => counts[v.choice as Choice]++);
      return {
        id: p.id, kind: p.kind as PollKind, refId: p.ref_id, label: p.label, deadline: p.deadline, anonymous: p.anonymous, locked: p.locked,
        counts,
        voters: p.anonymous ? [] : mine.map((v) => ({ name: members.find((m) => m.id === v.member_id)?.name ?? "Guest", choice: v.choice as Choice })),
        myChoice: (mine.find((v) => v.member_id === meId)?.choice as Choice | undefined) ?? null,
      };
    });
    return { id: g.id, trip: g.trip as unknown as TripState, me: members.find((m) => m.id === meId) ?? null, members, polls };
  });

export const addPoll = createServerFn({ method: "POST" })
  .validator((d) => creds.extend({ kind: z.enum(["stay", "flight", "activity"]), refId: z.string().min(1).max(200), label: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const db = await verify(data, true);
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
    const { data: p } = await db.from("poll_items").select("deadline, locked").eq("id", data.pollId).eq("group_id", data.groupId).maybeSingle();
    if (!p) throw new Error("Poll not found.");
    if (p.locked) throw new Error("This pick is already locked in.");
    if (p.deadline && Date.parse(p.deadline) <= Date.now()) throw new Error("Voting has closed.");
    const { error } = await db.from("poll_votes").upsert({ poll_item_id: data.pollId, member_id: data.memberId, choice: data.choice, updated_at: new Date().toISOString() });
    if (error) throw new Error("Couldn't save your vote.");
    return { ok: true };
  });
