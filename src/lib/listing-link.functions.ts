import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { listingSite, type ListingLookup } from "./listing-link";

/** Reads a pasted Airbnb, Vrbo or Booking.com link. POST so the link never appears in a request address or log. */
export const readListing = createServerFn({ method: "POST" })
  .validator((d) => z.object({ url: z.string().trim().min(1).max(2000) }).parse(d))
  .handler(async ({ data }): Promise<ListingLookup> => {
    if (!listingSite(data.url)) return { status: "unsupported" };
    const { consumeListingLookup, readListingLink } = await import("./listing-link.server");
    const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ?? getRequestIP() ?? "unknown";
    const allowed = await consumeListingLookup(ip);
    if (allowed !== "ok") return { status: allowed };
    return readListingLink(data.url);
  });
