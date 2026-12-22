import { createClient } from "@supabase/supabase-js";
import { bearerToken } from "./bearer";

// The assistant spends paid AI credits, so only a signed-in person may use it.
// Returns the caller's user id, or null when the request carries no valid sign-in.
export async function chatCaller(request: Request): Promise<string | null> {
  const token = bearerToken(request.headers.get("authorization"));
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !key) return null;
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.auth.getClaims(token);
    const sub = data?.claims?.sub;
    if (error || typeof sub !== "string" || !sub) return null;
    // Anonymous sessions need no real account, so they do not count as signed in.
    if (data.claims["is_anonymous"] === true) return null;
    return sub;
  } catch {
    return null;
  }
}
