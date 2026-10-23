import { createOpenAI } from "@ai-sdk/openai";
import { NoObjectGeneratedError, Output, streamText } from "ai";
import { z } from "zod";
import type { Suggestions, TripInput } from "./trip";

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

const schema = z.object({
  stays: z.array(
    z.object({
      type: z.enum(["airbnb", "hotel"]),
      name: z.string(),
      neighborhood: z.string(),
      nightlyPrice: z.number(),
      sleeps: z.number(),
      whyItFits: z.string(),
    }),
  ),
  activities: z.array(
    z.object({
      name: z.string(),
      category: z.string(),
      costPerPerson: z.number(),
      description: z.string(),
    }),
  ),
});

export class AiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function generateSuggestions(input: TripInput): Promise<Suggestions> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new AiError("AI is not configured.", 401);
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: createRunIdFetch(),
  });

  const occasion =
    input.tripType === "bachelor"
      ? "a bachelor or bachelorette party"
      : input.tripType === "couples"
        ? "a couples trip — the group is made up of couples"
        : "a group trip with friends";
  const coupleNote = input.tripType === "couples" ? " One bed per couple for stays, and keep activities couple-friendly." : "";

  const prompt = `Plan ${occasion}.
Destination: ${input.destination}
Dates: ${input.checkIn} to ${input.checkOut}
Group size: ${input.people} people
Vibe: ${input.vibe || "fun, social"}${coupleNote}
Budget per person: ${input.budget ? `$${input.budget} total` : "not specified"}
Flying in from: ${input.origins?.length ? input.origins.map((o) => `${o.city} (${o.travelers})`).join(", ") : "not specified"}
Flights: arrive ${input.departDate || input.checkIn}, leave ${input.returnDate || input.checkOut}

Return exactly 4 stays of type "airbnb" (whole houses or large rentals sleeping at least ${input.people}; nightlyPrice is for the whole house) and exactly 4 of type "hotel" (nightlyPrice is the total for enough rooms for the whole group, assuming 2 per room). Use real, well-known neighborhoods. Hotels should be real hotels where possible.
Then return 9 activities matched to the vibe across categories like Food, Nightlife, Outdoors, Sports, Chill, Experience. costPerPerson is a USD estimate (0 if free).
Keep whyItFits and description to one or two short, punchy sentences. All prices in USD, realistic estimates.`;

  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    instructions: "You are an expert group-trip planner who knows local neighborhoods, venues and typical prices.",
    prompt,
    output: Output.object({ schema }),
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

  let parsed: z.infer<typeof schema>;
  try {
    parsed = await result.output;
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) && error.text) {
      parsed = schema.parse(JSON.parse(error.text));
    } else {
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

  return {
    stays: parsed.stays.map((s, i) => ({ ...s, id: `s${i}` })),
    activities: parsed.activities.map((a, i) => ({ ...a, id: `a${i}` })),
  };
}
