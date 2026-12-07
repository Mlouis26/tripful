import { createOpenAI } from "@ai-sdk/openai";
import { NoObjectGeneratedError, Output, streamText } from "ai";
import { z } from "zod";
import type { Activity, Suggestions, TripInput } from "./trip";
import { personalizationContext } from "./trip";

function createRunIdFetch() {
  let runId: string | undefined;
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (runId && !headers.has("X-Lovable-AIG-Run-ID")) headers.set("X-Lovable-AIG-Run-ID", runId);
    const res = await fetch(input, { ...init, headers });
    runId ??= res.headers.get("X-Lovable-AIG-Run-ID")?.trim() || undefined;
    return res;
  };
}

const activitySchema = z.object({
  name: z.string(),
  category: z.string(),
  interest: z.string(),
  costPerPerson: z.number(),
  durationHours: z.number(),
  description: z.string(),
  whyThisPick: z.string(),
  linkType: z.enum(["venue", "experience", "event"]),
  bookingRequired: z.boolean(),
  website: z.string().nullable(),
});

/** Only public web hosts by name: no IP literals, localhost or internal names. */
function publicHost(u: URL): boolean {
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.startsWith("[") || h.includes(":")) return false;
  if (/^[\d.]+$/.test(h) || /^0x/i.test(h)) return false;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|arpa)$/.test(h)) return false;
  return /^[a-z0-9.-]+$/.test(h);
}

/** Never show an AI-guessed URL unless it actually loads. Redirects are followed by hand so every hop is checked. */
async function reachable(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const original = new URL(url);
    if (!publicHost(original)) return null;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      let u = original;
      for (let hop = 0; hop < 4; hop++) {
        const res = await fetch(u.toString(), { method: "GET", redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 Tripful link check" } });
        res.body?.cancel().catch(() => {});
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) return null;
          u = new URL(loc, u);
          if (!publicHost(u)) return null;
          continue;
        }
        return res.ok ? original.toString() : null;
      }
      return null;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return null;
  }
}
async function verifySites<T extends { website: string | null }>(list: T[]): Promise<T[]> {
  return Promise.all(list.map(async (a) => ({ ...a, website: await reachable(a.website) })));
}

const schema = z.object({
  stays: z.array(
    z.object({
      type: z.enum(["airbnb", "hotel"]),
      name: z.string(),
      neighborhood: z.string(),
      nightlyPrice: z.number(),
      sleeps: z.number(),
      whyItFits: z.string(),
      whyThisPick: z.string(),
    }),
  ),
  activities: z.array(activitySchema),
});

export class AiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function provider() {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new AiError("AI is not configured.", 401);
  return createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: createRunIdFetch(),
  });
}

function occasionOf(input: TripInput) {
  const occasion =
    input.tripType === "bachelor"
      ? "a bachelor or bachelorette party"
      : input.tripType === "couples"
        ? "a couples trip — the group is made up of couples"
        : "a group trip with friends";
  const coupleNote = input.tripType === "couples" ? " One bed per couple for stays, and keep activities couple-friendly." : "";
  return { occasion, coupleNote };
}

function interestRule(input: TripInput) {
  return input.interests?.length
    ? `Match these interests: ${input.interests.join(", ")}. Set "interest" to exactly one of those labels for each activity and spread activities across all of them.`
    : `Set "interest" to a short category label like Food, Nightlife, Outdoors, Sports, Chill or Experience.`;
}

const ACTIVITY_RULE = `costPerPerson is a USD estimate (0 if free). durationHours is a realistic estimate of how long it takes (e.g. 1.5).
linkType: "venue" for restaurants, bars and other fixed places; "event" for concerts, games and dated events; "experience" for tours, classes, private chefs and other bookable services.
bookingRequired: true when reservations or tickets are typically needed ahead of time.
website: the official homepage only if you are certain it exists (e.g. https://franklinbbq.com); otherwise null. Never guess or invent URLs.`;

async function run<T extends z.ZodTypeAny>(schemaT: T, prompt: string): Promise<z.infer<T>> {
  const result = streamText({
    model: provider().responses("openai/gpt-6-astra"),
    instructions: "You are an expert group-trip planner who knows local neighborhoods, venues and typical prices.",
    prompt,
    output: Output.object({ schema: schemaT }),
    maxRetries: 0,
    providerOptions: {
      openai: {
        forceReasoning: true,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    },
  });
  try {
    return (await result.output) as z.infer<T>;
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) && error.text) return schemaT.parse(JSON.parse(error.text));
    const status = (error as { statusCode?: number })?.statusCode ?? 500;
    console.error("AI error", error);
    const msg =
      status === 429
        ? "Too many requests right now — please try again in a minute."
        : status === 402
          ? "AI credits are used up for this workspace. Add credits to keep generating trips."
          : "Couldn't generate suggestions. Please try again.";
    throw new AiError(msg, status);
  }
}

function tripContext(input: TripInput) {
  const { occasion, coupleNote } = occasionOf(input);
  return `Plan ${occasion}.
Destination: ${input.destination}
Dates: ${input.checkIn} to ${input.checkOut}
Group size: ${input.people} people
Vibe: ${input.vibe || "fun, social"}${coupleNote}
${personalizationContext(input)}`;
}

export async function generateActivities(
  input: TripInput,
  opts: { like?: { name: string; category: string; interest?: string | undefined } | undefined; exclude: string[]; count: number },
): Promise<Activity[]> {
  const prompt = `${tripContext(input)}

Return exactly ${opts.count} NEW activities${opts.like ? ` similar to "${opts.like.name}" (${opts.like.interest || opts.like.category}) — same kind of experience, different venues` : " matched to the vibe"}.
Do not repeat any of these: ${opts.exclude.join("; ") || "none"}.
${opts.like?.interest ? `Set "interest" to "${opts.like.interest}".` : interestRule(input)}
${ACTIVITY_RULE} Keep description to one or two short sentences.`;
  const parsed = await run(z.object({ activities: z.array(activitySchema) }), prompt);
  const stamp = Date.now().toString(36);
  return (await verifySites(parsed.activities)).map((a, i) => ({ ...a, id: `a${stamp}${i}` }));
}

export async function generateSpecialRequest(input: TripInput, request: string, exclude: string[]): Promise<Activity[]> {
  const prompt = `${tripContext(input)}

The group has a special request: "${request}"
Return 3 or 4 real options (venues, providers or services in ${input.destination}) that match this request as closely as possible, including any budget, day or cuisine mentioned.
Do not repeat any of these: ${exclude.join("; ") || "none"}.
Set "interest" to "Special requests".
${ACTIVITY_RULE} Keep description to one or two short sentences and mention how it fits the request.`;
  const parsed = await run(z.object({ activities: z.array(activitySchema) }), prompt);
  const stamp = Date.now().toString(36);
  return (await verifySites(parsed.activities.slice(0, 4))).map((a, i) => ({ ...a, interest: "Special requests", id: `r${stamp}${i}` }));
}

export async function generateSuggestions(input: TripInput): Promise<Suggestions> {
  const wantA = (input.lodging ?? "both") !== "hotel";
  const wantH = (input.lodging ?? "both") !== "airbnb";
  const lodgingAsk = [
    wantA ? `exactly 4 stays of type "airbnb" (whole houses or large rentals sleeping at least ${input.people}; nightlyPrice is for the whole house)` : "",
    wantH ? `exactly 4 stays of type "hotel" (nightlyPrice is the total for enough rooms for the whole group, assuming 2 per room; real hotels where possible)` : "",
  ].filter(Boolean).join(" and ");

  const prompt = `${tripContext(input)}
Budget per person: ${input.budget ? `$${input.budget} total` : "not specified"}
Flying in from: ${input.origins?.length ? input.origins.map((o) => `${o.city} (${o.travelers})`).join(", ") : "not specified"}
Flights: arrive ${input.departDate || input.checkIn}, leave ${input.returnDate || input.checkOut}

Return ${lodgingAsk}. Use real, well-known neighborhoods. Return no other stay types.
Then return 10 activities. ${interestRule(input)}
${ACTIVITY_RULE}
Keep whyItFits and description to one or two short, punchy sentences. All prices in USD, realistic estimates.`;

  const parsed = await run(schema, prompt);
  return {
    stays: parsed.stays.filter((s) => (s.type === "airbnb" ? wantA : wantH)).map((s, i) => ({ ...s, id: `s${i}` })),
    activities: (await verifySites(parsed.activities)).map((a, i) => ({ ...a, id: `a${i}` })),
  };
}
