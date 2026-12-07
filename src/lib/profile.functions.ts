import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getProfile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("profiles").select("display_name, avatar_url, preferences").eq("id", context.userId).single();
  if (error) throw new Error("Could not load your profile.");
  return data;
});
export const updateProfile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ displayName: z.string().trim().max(100) }).parse(d)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from("profiles").update({ display_name: data.displayName }).eq("id", context.userId);
  if (error) throw new Error("Could not update your profile.");
  return true;
});