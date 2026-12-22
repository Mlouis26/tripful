import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PHONE_CODE_WINDOW_MS, phoneRequestAllowed } from "./phone";

async function phoneHash(phone: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Checking and counting are separate steps: a request is counted only after the visitor check passed and a
// code was really sent, so nobody can use up another person's allowance with requests that never send anything.
export async function phoneCodeAllowed(phone: string) {
  const hash = await phoneHash(phone);
  const since = new Date(Date.now() - PHONE_CODE_WINDOW_MS).toISOString();
  // Old rows are cleaned only when this number next requests a code; no polling job.
  await supabaseAdmin.from("phone_code_requests").delete().eq("phone_hash", hash).lt("requested_at", since);
  const recent = await supabaseAdmin.from("phone_code_requests").select("id", { count: "exact", head: true }).eq("phone_hash", hash).gte("requested_at", since);
  if (recent.error) return { allowed: false as const, error: "Could not request a code. Please try again." };
  if (!phoneRequestAllowed(recent.count ?? 0)) return { allowed: false as const, error: "Too many code requests. You can request 3 codes per phone number per hour." };
  return { allowed: true as const };
}

export async function recordPhoneCodeSent(phone: string) {
  await supabaseAdmin.from("phone_code_requests").insert({ phone_hash: await phoneHash(phone) });
}
