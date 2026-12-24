import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { groupCredentials } from "./group-credentials";
import { finalizeResults, reopenResults } from "./group-results.server";

const expectedPoll = z.object({ id: z.string().uuid(), kind: z.enum(["stay", "flight", "activity"]), refId: z.string().min(1).max(200), locked: z.boolean(), notPicked: z.boolean() });
const expectedTrip = z.record(z.string(), z.unknown()).refine((t) => JSON.stringify(t).length <= 200000, "Trip is too large.");

export const finalizeGroupResults = createServerFn({ method: "POST" })
  .inputValidator((d) => groupCredentials.extend({ expectedTrip, expectedPolls: z.array(expectedPoll).max(200), selectedPollIds: z.array(z.string().uuid()).max(200) }).parse(d))
  .handler(({ data }) => finalizeResults(data));

export const reopenGroupResults = createServerFn({ method: "POST" })
  .inputValidator((d) => groupCredentials.extend({ status: z.enum(["voting", "draft"]).optional() }).parse(d))
  .handler(({ data }) => reopenResults(data, data.status ?? "voting"));
