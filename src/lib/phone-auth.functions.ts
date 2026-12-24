import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { phoneAuthError } from "./phone";

const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a valid phone number.");
const requestSchema = z.object({ phone: phoneSchema, captchaToken: z.string().min(1).max(8192) });

function publicAuthClient(url: string, key: string) {
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
      if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

export const getPhoneAuthConfig = createServerFn({ method: "GET" }).handler(() => ({
  // Turnstile site keys are public by design; the secret key stays in Cloud Auth settings.
  turnstileSiteKey: process.env["TURNSTILE_SITE_KEY"] ?? "",
}));

export const requestPhoneSignInCode = createServerFn({ method: "POST" })
  .inputValidator((input) => requestSchema.parse(input))
  .handler(async ({ data }) => {
    const { phoneCodeAllowed, recordPhoneCodeSent } = await import("./phone-request-limit.server");
    const limit = await phoneCodeAllowed(data.phone);
    if (!limit.allowed && limit.error) return { ok: false as const, error: limit.error };
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return { ok: false as const, error: "Phone sign-in is not configured yet. Please use email or Google meanwhile." };
    if (!limit.allowed) {
      // Over the limit: nothing is texted, but the visitor check still has to pass, exactly as it would for a
      // number under the limit. Otherwise a made-up check would get "sent" here and "check failed" there, and
      // the difference would give the limit away. A password sign-in for an account that cannot exist makes
      // the auth service run the same check without sending anything.
      const probe = await publicAuthClient(url, key).auth.signInWithPassword({
        email: `no-such-user-${crypto.randomUUID()}@invalid.tripful.app`, password: crypto.randomUUID(), options: { captchaToken: data.captchaToken },
      });
      if (probe.error && probe.error.message.toLowerCase().includes("captcha")) return { ok: false as const, error: phoneAuthError(probe.error) };
      return { ok: true as const };
    }
    const { error } = await publicAuthClient(url, key).auth.signInWithOtp({ phone: data.phone, options: { captchaToken: data.captchaToken } });
    if (error) return { ok: false as const, error: phoneAuthError(error) };
    await recordPhoneCodeSent(data.phone);
    return { ok: true as const };
  });

export const requestPhoneLinkCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ phone: phoneSchema }).parse(input))
  .handler(async ({ data }) => {
    const { phoneCodeAllowed, recordPhoneCodeSent } = await import("./phone-request-limit.server");
    const limit = await phoneCodeAllowed(data.phone);
    if (!limit.allowed) return limit.error ? { ok: false as const, error: limit.error } : { ok: true as const };
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const authorization = getRequest()?.headers.get("authorization");
    if (!url || !key || !authorization) return { ok: false as const, error: "Your session expired. Sign in again and retry." };
    const response = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: key, Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ phone: data.phone }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string; msg?: string; error_description?: string } | null;
      return { ok: false as const, error: phoneAuthError(new Error(body?.message ?? body?.msg ?? body?.error_description ?? "Could not add this phone number.")) };
    }
    await recordPhoneCodeSent(data.phone);
    return { ok: true as const };
  });
