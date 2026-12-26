// Guest list writes. Every caller has already been checked as the signed-in owner of the group.
// Phone numbers are never logged and never returned to anyone but that owner.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hashToken, newToken } from "./group-token";
import { checkGuest, cleanName, nameKey, type Guest } from "./guests";

const WINDOW_MS = 60 * 60 * 1000;
const LIMITS = { group: 10, guest: 200 } as const;
type Kind = keyof typeof LIMITS;
export const GROUP_LIMIT_ERROR = "You've started a lot of groups in the last hour. Try again a little later.";
export const GUEST_LIMIT_ERROR = "You've added a lot of guests in the last hour. Try again a little later.";
const NOT_YOURS = "This guest list isn't available to this account.";

/** A simple hourly count per account: a basic guard against bursts, not abuse-proof protection. */
async function allowed(userId: string, kind: Kind) {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  await supabaseAdmin.from("guest_list_requests").delete().eq("user_id", userId).lt("requested_at", since);
  const { count, error } = await supabaseAdmin.from("guest_list_requests").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", kind).gte("requested_at", since);
  return !error && (count ?? 0) < LIMITS[kind];
}
async function record(userId: string, kind: Kind) {
  await supabaseAdmin.from("guest_list_requests").insert({ user_id: userId, kind });
}

/** 96 random bits: the secret part of an invite link. */
function newInviteKey() {
  return newToken().slice(0, 24);
}

export async function ownedGroup(userId: string, groupId: string) {
  const { data: g } = await supabaseAdmin.from("trip_groups").select("id, owner_user_id, plan_ready, invite_key").eq("id", groupId).maybeSingle();
  if (!g || g.owner_user_id !== userId) throw new Error(NOT_YOURS);
  return g;
}

export async function findGroup(userId: string, tripId: string) {
  const { data: g } = await supabaseAdmin.from("trip_groups").select("id, plan_ready").eq("source_trip_id", tripId).eq("owner_user_id", userId).maybeSingle();
  return g ? { groupId: g.id, planReady: g.plan_ready } : null;
}

type Ensure = {
  tripId: string; organizerName: string; trip: Record<string, unknown>; planReady: boolean; attach: boolean;
  creds?: { memberId: string; token: string } | undefined;
};
/** The one way a group comes to exist for a saved trip: returns the trip's group, creating it only when there is none. */
export async function ensureGroup(userId: string, d: Ensure) {
  const db = supabaseAdmin;
  const find = () => db.from("trip_groups").select("id, owner_user_id, plan_ready, invite_key").eq("source_trip_id", d.tripId).maybeSingle();
  let { data: g } = await find();
  let created = false;
  if (!g) {
    if (!(await allowed(userId, "group"))) throw new Error(GROUP_LIMIT_ERROR);
    const ins = await db.from("trip_groups").insert({ trip: d.trip as never, owner_user_id: userId, source_trip_id: d.tripId, plan_ready: d.planReady, invite_key: newInviteKey() }).select("id, owner_user_id, plan_ready, invite_key").single();
    if (ins.error) {
      // Someone else (a second tab, a double tap) created it first: the database allows one group per trip.
      g = (await find()).data;
    } else {
      g = ins.data;
      created = true;
      await record(userId, "group");
    }
  }
  if (!g) throw new Error("Couldn't create the group. Try again.");
  if (g.owner_user_id !== userId) throw new Error(NOT_YOURS);
  // The group page is the live copy once a plan is there, so it is only replaced by an explicit rebuild.
  const write = created ? false : d.planReady ? !g.plan_ready || d.attach : !g.plan_ready;
  if (write) {
    const { error } = await db.from("trip_groups").update({ trip: d.trip as never, plan_ready: d.planReady }).eq("id", g.id);
    if (error) throw new Error("Couldn't save the plan to your group. Try again.");
  }
  const planReady = created || write ? d.planReady : g.plan_ready;
  const { data: org } = await db.from("group_members").select("id, token_hash").eq("group_id", g.id).eq("is_organizer", true).order("joined_at").limit(1).maybeSingle();
  if (org) {
    if (d.creds && d.creds.memberId === org.id && org.token_hash === (await hashToken(d.creds.token))) return { groupId: g.id, memberId: org.id, token: d.creds.token, planReady, inviteKey: g.invite_key };
    // The owner on a new browser: issue a fresh organizer pass.
    const token = newToken();
    await db.from("group_members").update({ token_hash: await hashToken(token) }).eq("id", org.id);
    return { groupId: g.id, memberId: org.id, token, planReady, inviteKey: g.invite_key };
  }
  const token = newToken();
  const { data: m, error } = await db.from("group_members").insert({ group_id: g.id, name: cleanName(d.organizerName), token_hash: await hashToken(token), is_organizer: true }).select("id").single();
  if (error) throw new Error("Couldn't create the group. Try again.");
  return { groupId: g.id, memberId: m.id, token, planReady, inviteKey: g.invite_key };
}

/** A group made before guest lists existed is tied to the account of the organizer who opens its guest list. */
export async function claimGroup(userId: string, c: { groupId: string; memberId: string; token: string }) {
  const db = supabaseAdmin;
  const { data: m } = await db.from("group_members").select("id, token_hash, is_organizer").eq("id", c.memberId).eq("group_id", c.groupId).maybeSingle();
  if (!m || !m.is_organizer || m.token_hash !== (await hashToken(c.token))) throw new Error("Only the organizer can do that.");
  const { data: g } = await db.from("trip_groups").select("id, owner_user_id").eq("id", c.groupId).maybeSingle();
  if (!g) throw new Error("Trip not found.");
  if (g.owner_user_id === userId) return;
  if (g.owner_user_id) throw new Error(NOT_YOURS);
  await db.from("trip_groups").update({ owner_user_id: userId }).eq("id", g.id).is("owner_user_id", null);
  // Guests who already joined go on the list so nobody is counted twice.
  const { data: ms } = await db.from("group_members").select("id, name").eq("group_id", g.id).eq("is_organizer", false).order("joined_at");
  const seen = new Set<string>();
  for (const x of ms ?? []) {
    let name = cleanName(x.name).slice(0, 40) || "Guest";
    for (let i = 2; seen.has(nameKey(name)); i++) name = `${cleanName(x.name).slice(0, 36)} ${i}`;
    seen.add(nameKey(name));
    await db.from("group_guests").insert({ group_id: g.id, owner_user_id: userId, name, member_id: x.id });
  }
}

async function roster(groupId: string) {
  const [{ data: guests }, { data: org }] = await Promise.all([
    supabaseAdmin.from("group_guests").select("id, name, phone, member_id").eq("group_id", groupId),
    supabaseAdmin.from("group_members").select("id, name").eq("group_id", groupId).eq("is_organizer", true).order("joined_at").limit(1).maybeSingle(),
  ]);
  return { guests: guests ?? [], organizer: org };
}

export async function organizerName(groupId: string) {
  return (await roster(groupId)).organizer?.name ?? "";
}

function firstError(errors: { name?: string; phone?: string; list?: string }) {
  return errors.list ?? errors.name ?? errors.phone ?? "Check the guest's details.";
}

export async function addGuest(userId: string, groupId: string, entry: { name: string; phone: string }): Promise<Guest> {
  await ownedGroup(userId, groupId);
  if (!(await allowed(userId, "guest"))) throw new Error(GUEST_LIMIT_ERROR);
  const { guests, organizer } = await roster(groupId);
  const checked = checkGuest(entry, guests, organizer?.name ?? "");
  if (!checked.ok) throw new Error(firstError(checked.errors));
  const { data, error } = await supabaseAdmin.from("group_guests").insert({ group_id: groupId, owner_user_id: userId, name: checked.name, phone: checked.phone }).select("id, name, phone, covered").single();
  if (error) throw new Error("Couldn't add that guest. The name or number may already be on the list, or the list is full.");
  await record(userId, "guest");
  return { id: data.id, name: data.name, phone: data.phone, covered: data.covered, joined: false };
}

export async function updateGuest(userId: string, groupId: string, guestId: string, patch: { name?: string | undefined; phone?: string | undefined; covered?: boolean | undefined }) {
  await ownedGroup(userId, groupId);
  const { guests, organizer } = await roster(groupId);
  const current = guests.find((g) => g.id === guestId);
  if (!current) throw new Error("That guest is no longer on the list.");
  const next: { name?: string; phone?: string | null; covered?: boolean } = {};
  if (patch.name !== undefined || patch.phone !== undefined) {
    const checked = checkGuest({ name: patch.name ?? current.name, phone: patch.phone ?? current.phone }, guests, organizer?.name ?? "", guestId);
    if (!checked.ok) throw new Error(firstError(checked.errors));
    next.name = checked.name;
    next.phone = checked.phone;
  }
  if (patch.covered !== undefined) next.covered = patch.covered;
  const { error } = await supabaseAdmin.from("group_guests").update(next).eq("id", guestId).eq("group_id", groupId);
  if (error) throw new Error("Couldn't save that guest. The name or number may already be on the list.");
  // Someone who already joined shows up under the new name everywhere.
  if (next.name && current.member_id) await supabaseAdmin.from("group_members").update({ name: next.name }).eq("id", current.member_id).eq("group_id", groupId);
}

export async function removeGuest(userId: string, groupId: string, guestId: string) {
  await ownedGroup(userId, groupId);
  const db = supabaseAdmin;
  const { data: g } = await db.from("group_guests").select("id, member_id").eq("id", guestId).eq("group_id", groupId).maybeSingle();
  if (!g) return { inviteKey: null };
  if (g.member_id) {
    const { count } = await db.from("payments").select("id", { count: "exact", head: true }).eq("member_id", g.member_id);
    if ((count ?? 0) > 0) throw new Error("This guest has payments recorded. Remove those in Payments first.");
  }
  // Someone who joined still holds the old link, so a new invite code replaces it before they are removed:
  // if that fails nothing has changed and the organizer can try again.
  let inviteKey: string | null = null;
  if (g.member_id) {
    inviteKey = newInviteKey();
    const { error: keyError } = await db.from("trip_groups").update({ invite_key: inviteKey }).eq("id", groupId);
    if (keyError) throw new Error("Couldn't remove that guest.");
  }
  // The row goes first, so the number is gone even if the next step fails.
  const { error } = await db.from("group_guests").delete().eq("id", guestId).eq("group_id", groupId);
  if (error) throw new Error("Couldn't remove that guest.");
  if (g.member_id) await db.from("group_members").delete().eq("id", g.member_id).eq("group_id", groupId).eq("is_organizer", false);
  return { inviteKey };
}

export async function renameOrganizer(userId: string, groupId: string, name: string) {
  await ownedGroup(userId, groupId);
  const { guests, organizer } = await roster(groupId);
  if (!organizer) throw new Error("Trip not found.");
  const clean = cleanName(name);
  if (guests.some((g) => nameKey(g.name) === nameKey(clean))) throw new Error("A guest already has that name.");
  await supabaseAdmin.from("group_members").update({ name: clean }).eq("id", organizer.id);
}
