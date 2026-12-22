import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { TripState } from "./trip";
import { setPlanSchema } from "./persistence";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Every function that asks the AI for ideas spends paid credits, so each one requires a signed-in person.

const inputSchema = z.object({
  destination: z.string().trim().min(1).max(120),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  people: z.number().int().min(1).max(60),
  vibe: z.string().max(500),
  budget: z.number().min(0).max(100000).nullable().optional(),
  tripType: z.enum(["bachelor", "group", "couples"]).optional(),
  origins: z.array(z.object({ city: z.string().trim().min(1).max(80), travelers: z.number().int().min(1).max(60) })).max(20).optional(),
  departDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lodging: z.enum(["airbnb", "hotel", "both"]).optional(),
  interests: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  pace: z.enum(["Relaxed", "Balanced", "Packed"]).optional(),
  groupVibe: z.enum(["Chill", "Party", "Luxury", "Budget-friendly", "Adventurous"]).optional(),
  notes: z.string().trim().max(500).optional(),
  setPlans: z.array(setPlanSchema).max(20).optional(),
});

export const moreActivities = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({
      input: inputSchema,
      like: z.object({ name: z.string().max(200), category: z.string().max(80), interest: z.string().max(80).optional() }).optional(),
      exclude: z.array(z.string().max(200)).max(100),
      count: z.number().int().min(1).max(12),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { generateActivities, AiError } = await import("./ai.server");
    try {
      return { ok: true as const, activities: await generateActivities(data.input, data) };
    } catch (e) {
      return { ok: false as const, error: e instanceof AiError ? e.message : "Something went wrong." };
    }
  });

export const specialRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ input: inputSchema, request: z.string().trim().min(3).max(500), exclude: z.array(z.string().max(200)).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { generateSpecialRequest, AiError } = await import("./ai.server");
    try {
      return { ok: true as const, activities: await generateSpecialRequest(data.input, data.request, data.exclude) };
    } catch (e) {
      return { ok: false as const, error: e instanceof AiError ? e.message : "Something went wrong." };
    }
  });

export const generateTrip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => inputSchema.parse(d))
  .handler(async ({ data }) => {
    const { generateSuggestions, AiError } = await import("./ai.server");
    try {
      return { ok: true as const, suggestions: await generateSuggestions(data) };
    } catch (e) {
      return { ok: false as const, error: e instanceof AiError ? e.message : "Something went wrong." };
    }
  });

// trips is server-only: links work by unguessable id, but nobody can list every trip.
async function db() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

export const saveTrip = createServerFn({ method: "POST" })
  .validator((d: TripState) => d)
  .handler(async ({ data }) => {
    if (JSON.stringify(data).length >= 200000) throw new Error("Trip is too large.");
    const { data: row, error } = await (await db()).from("trips").insert({ data: data as never }).select("id").single();
    if (error) throw new Error("Could not save trip");
    return { id: row.id as string };
  });

export const getTrip = createServerFn({ method: "GET" })
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { data: row } = await (await db()).from("trips").select("data").eq("id", data.id).eq("is_shared", true).maybeSingle();
    return (row?.data as TripState | undefined) ?? null;
  });
