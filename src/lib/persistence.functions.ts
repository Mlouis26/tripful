import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { draftSchema, guestOwnsTrip, tripColumns } from "./persistence";
import { changeLinkedTripStatus } from "./group-results.server";

const tokenSchema = z.string().min(64).max(100);
const saveSchema = z.object({ id: z.string().uuid(), snapshot: draftSchema });
async function hashToken(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const saveGuestDraft = createServerFn({ method: "POST" }).inputValidator((d) => saveSchema.extend({ token: tokenSchema }).parse(d)).handler(async ({ data }) => {
  const hash = await hashToken(data.token);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing, error: readError } = await supabaseAdmin.from("trips").select("owner_user_id, guest_token, is_shared").eq("id", data.id).maybeSingle();
  if (readError) throw new Error("Could not save trip.");
  if (existing && !guestOwnsTrip(existing, hash)) throw new Error("Trip not available.");
  const payload = { ...tripColumns(data.snapshot), data: data.snapshot as unknown as NonNullable<Json> };
  const result = existing
    ? await supabaseAdmin.from("trips").update(payload).eq("id", data.id).eq("guest_token", hash).is("owner_user_id", null).eq("is_shared", false).select("id").single()
    : await supabaseAdmin.from("trips").insert({ ...payload, id: data.id, name: `${payload.destination || "Untitled"} trip`, guest_token: hash, is_shared: false }).select("id").single();
  if (result.error) throw new Error("Could not save trip. Please retry.");
  return result.data.id;
});

export const getGuestDraft = createServerFn({ method: "POST" }).inputValidator((d) => z.object({ id: z.string().uuid(), token: tokenSchema }).parse(d)).handler(async ({ data }) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row, error } = await supabaseAdmin.from("trips").select("data").eq("id", data.id).eq("guest_token", await hashToken(data.token)).is("owner_user_id", null).eq("is_shared", false).maybeSingle();
  if (error) throw new Error("Could not load trip.");
  return row ? draftSchema.parse(row.data) : null;
});

export const claimGuestTrips = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ token: tokenSchema }).parse(d)).handler(async ({ data, context }) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("trips").update({ owner_user_id: context.userId, guest_token: null }).eq("guest_token", await hashToken(data.token)).is("owner_user_id", null).eq("is_shared", false);
  if (error) throw new Error("Could not attach your guest trips. Try again.");
  return true;
});

export const saveOwnedDraft = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => saveSchema.parse(d)).handler(async ({ data, context }) => {
  const payload = { ...tripColumns(data.snapshot), data: data.snapshot as unknown as NonNullable<Json> };
  const { data: existing, error: readError } = await context.supabase.from("trips").select("id").eq("id", data.id).maybeSingle();
  if (readError) throw new Error("Could not save trip.");
  const result = existing
    ? await context.supabase.from("trips").update(payload).eq("id", data.id).select("id").single()
    : await context.supabase.from("trips").insert({ ...payload, id: data.id, owner_user_id: context.userId, is_shared: false, name: `${payload.destination || "Untitled"} trip` }).select("id").single();
  if (result.error) throw new Error("Could not save trip. Please retry.");
  return result.data.id;
});

export const getOwnedDraft = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d)).handler(async ({ data, context }) => {
  const { data: row, error } = await context.supabase.from("trips").select("data").eq("id", data.id).eq("is_shared", false).maybeSingle();
  if (error) throw new Error("Could not load trip.");
  return row ? draftSchema.parse(row.data) : null;
});

export const listOwnedTrips = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("trips").select("id, name, destination, check_in, check_out, status, updated_at").eq("is_shared", false).order("updated_at", { ascending: false });
  if (error) throw new Error("Could not load your trips.");
  return data;
});

export const changeOwnedTrip = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid(), action: z.enum(["rename", "duplicate", "delete", "status"]), name: z.string().trim().min(1).max(120).optional(), status: z.enum(["draft", "voting", "finalized"]).optional(), confirmReopen: z.boolean().optional() }).parse(d)).handler(async ({ data, context }) => {
  if (data.action === "delete") {
    const { error } = await context.supabase.from("trips").delete().eq("id", data.id);
    if (error) throw new Error("Could not delete trip.");
    return { id: data.id };
  }
  if (data.action === "status") {
    if (!data.status) throw new Error("Choose a status.");
    const linked = await changeLinkedTripStatus(context.userId, data.id, data.status, data.confirmReopen ?? false);
    if (linked.kind === "review") return { id: data.id, reviewGroupId: linked.groupId };
    if (linked.kind === "confirm") return { id: data.id, reopenGroupId: linked.groupId, hasPayments: linked.hasPayments };
    if (linked.kind === "done") return { id: data.id };
  }
  if (data.action === "rename" || data.action === "status") {
    if (data.action === "rename" && !data.name) throw new Error("Enter a trip name.");
    if (data.action === "status" && !data.status) throw new Error("Choose a status.");
    const { error } = await context.supabase.from("trips").update(data.action === "rename" ? { name: data.name ?? "" } : { status: data.status ?? "draft" }).eq("id", data.id).select("id").single();
    if (error) throw new Error("Could not update trip.");
    return { id: data.id };
  }
  const { data: row, error } = await context.supabase.from("trips").select("*").eq("id", data.id).eq("is_shared", false).single();
  if (error) throw new Error("Trip not available.");
  const { id: _id, created_at: _created, updated_at: _updated, ...copy } = row;
  const { data: duplicate, error: insertError } = await context.supabase.from("trips").insert({ ...copy, owner_user_id: context.userId, guest_token: null, name: `${row.name.slice(0, 113)} (copy)`, status: "draft", is_shared: false }).select("id").single();
  if (insertError) throw new Error("Could not duplicate trip.");
  return duplicate;
});