import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { addGuest, claimGroup, ensureGroup, findGroup, organizerName, ownedGroup, removeGuest, renameOrganizer, updateGuest } from "./guests.server";
import { GUEST_NAME_MAX, type Guest } from "./guests";

// The guest list belongs to the signed-in organizer. Guests who join from the link never reach these.
const id = z.string().uuid();
const guestName = z.string().trim().min(1).max(GUEST_NAME_MAX);
const phone = z.string().max(30);
const trip = z.record(z.string(), z.unknown()).refine((t) => JSON.stringify(t).length <= 200000, "Trip is too large.");
const pass = z.object({ memberId: id, token: z.string().min(10).max(100) });

export const findTripGroup = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tripId: id }).parse(d))
  .handler(({ data, context }) => findGroup(context.userId, data.tripId));

/** Get-or-create: a saved trip has one group, however many times this runs. */
export const ensureTripGroup = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tripId: id, organizerName: guestName, trip, planReady: z.boolean(), attach: z.boolean(), creds: pass.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    // Row-level security answers only for the caller's own private trips.
    const { data: own } = await context.supabase.from("trips").select("id").eq("id", data.tripId).maybeSingle();
    if (!own) throw new Error("Save your trip first, then try again.");
    return ensureGroup(context.userId, data);
  });

export const claimLegacyGroup = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => pass.extend({ groupId: id }).parse(d))
  .handler(async ({ data, context }) => {
    await claimGroup(context.userId, data);
    return { ok: true };
  });

export const listGuests = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ groupId: id }).parse(d))
  .handler(async ({ data, context }): Promise<{ organizerName: string; guests: Guest[]; inviteKey: string | null }> => {
    const owned = await ownedGroup(context.userId, data.groupId);
    // Read as the signed-in person: row-level security returns numbers only to the list's owner.
    const { data: rows, error } = await context.supabase.from("group_guests").select("id, name, phone, covered, member_id").eq("group_id", data.groupId).order("created_at");
    if (error) throw new Error("Couldn't load your guest list.");
    return {
      inviteKey: owned.invite_key,
      organizerName: await organizerName(data.groupId),
      guests: (rows ?? []).map((g) => ({ id: g.id, name: g.name, phone: g.phone, covered: g.covered, joined: !!g.member_id, memberId: g.member_id })),
    };
  });

export const addGuestToList = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ groupId: id, name: guestName, phone }).parse(d))
  .handler(({ data, context }) => addGuest(context.userId, data.groupId, { name: data.name, phone: data.phone }));

export const updateGuestOnList = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ groupId: id, guestId: id, name: guestName.optional(), phone: phone.optional(), covered: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await updateGuest(context.userId, data.groupId, data.guestId, { name: data.name, phone: data.phone, covered: data.covered });
    return { ok: true };
  });

export const removeGuestFromList = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ groupId: id, guestId: id }).parse(d))
  .handler(async ({ data, context }) => {
    // A new invite code comes back when the guest had joined, so the organizer's link updates at once.
    return removeGuest(context.userId, data.groupId, data.guestId);
  });

export const renameGroupOrganizer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ groupId: id, name: guestName }).parse(d))
  .handler(async ({ data, context }) => {
    await renameOrganizer(context.userId, data.groupId, data.name);
    return { ok: true };
  });
