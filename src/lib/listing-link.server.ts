// Fetches a pasted listing page the way a link preview does. Never logs or stores the link.
import { canonicalLink, hasFacts, isBlockedAddress, listingSite, lookupAllowed, parseListingPage, LOOKUP_WINDOW_MS, type ListingFacts, type ListingLookup } from "./listing-link";

const TIMEOUT_MS = 5000;
const MAX_BYTES = 1024 * 1024;
const MAX_REQUESTS = 3; // the pasted link plus at most two same-site redirects or one canonical page
// Says honestly what is asking; a site that refuses it is left alone.
const USER_AGENT = "Mozilla/5.0 (compatible; TripfulLinkPreview/1.0; +https://tripful.lovable.app)";

class Refused extends Error {
  constructor(readonly status: Exclude<ListingLookup["status"], "ok">) { super(status); }
}

const NO_RECORDS = new Set(["ENODATA", "ENOTFOUND", "ENOTIMP", "ESERVFAIL"]);

/** The host's addresses, from the runtime's resolver or, where that is missing, DNS over HTTPS. */
async function resolveAddresses(host: string, signal: AbortSignal): Promise<string[]> {
  try {
    const dns = await import("node:dns/promises");
    const settle = (p: Promise<string[]>) => p.catch((e: unknown) => {
      if (NO_RECORDS.has(String((e as { code?: unknown } | null)?.code))) return [] as string[];
      throw e;
    });
    const expired = new Promise<never>((_, reject) => { signal.addEventListener("abort", () => reject(new Error("dns timeout")), { once: true }); });
    const found = (await Promise.race([Promise.all([settle(dns.resolve4(host)), settle(dns.resolve6(host))]), expired])).flat();
    if (found.length) return found;
  } catch {
    // This runtime has no usable resolver: ask over HTTPS instead.
  }
  const lookup = async (type: "A" | "AAAA") => {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal });
    if (!res.ok) throw new Refused("failed");
    const body = (await res.json()) as { Answer?: { type: number; data: string }[] };
    return (body.Answer ?? []).filter((a) => a.type === (type === "A" ? 1 : 28)).map((a) => a.data);
  };
  return (await Promise.all([lookup("A"), lookup("AAAA")])).flat();
}

/** Every address the host resolves to must be a public one. Anything unclear is refused. */
async function assertPublicHost(host: string, signal: AbortSignal) {
  const addresses = await resolveAddresses(host, signal);
  if (!addresses.length) throw new Refused("failed");
  if (addresses.some(isBlockedAddress)) throw new Refused("unsupported");
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    const room = MAX_BYTES - size;
    chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
    size += Math.min(value.byteLength, room);
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder("utf-8").decode(all);
}

async function fetchPage(url: string, signal: AbortSignal): Promise<{ html: string } | { redirect: string }> {
  {
    await assertPublicHost(new URL(url).hostname, signal);
    const res = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.8" },
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      const location = res.headers.get("location");
      if (!location) throw new Refused("nothing");
      return { redirect: new URL(location, url).href };
    }
    if (res.status === 404 || res.status === 410) { await res.body?.cancel().catch(() => {}); throw new Refused("not-found"); }
    // Anything but a plain 200 (bot checks answer 202, 403 or 429) means the site said no. We don't push further.
    if (res.status !== 200) { await res.body?.cancel().catch(() => {}); throw new Refused("blocked"); }
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!type.startsWith("text/html") && !type.startsWith("application/xhtml+xml")) { await res.body?.cancel().catch(() => {}); throw new Refused("nothing"); }
    return { html: await readCapped(res) };
  }
}

export async function readListingLink(raw: string): Promise<ListingLookup> {
  const site = listingSite(raw);
  if (!site) return { status: "unsupported" };
  let url = new URL(raw.trim()).href;
  let triedCanonical = false;
  // One 5 second budget for the whole lookup, redirects and the canonical page included.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let i = 0; i < MAX_REQUESTS; i++) {
      const page = await fetchPage(url, controller.signal);
      if ("redirect" in page) {
        // Only followed when it stays on the same site; a hop anywhere else ends the lookup.
        if (listingSite(page.redirect) !== site) return { status: "nothing" };
        url = page.redirect;
        continue;
      }
      // The dates in the pasted link are what a price would be tied to, so parse against the pasted link.
      const facts: ListingFacts = parseListingPage(page.html, raw);
      if (hasFacts(facts)) return { status: "ok", facts };
      const canonical = triedCanonical ? null : canonicalLink(page.html, url);
      if (!canonical) return { status: "nothing" };
      triedCanonical = true;
      url = canonical;
    }
    return { status: "nothing" };
  } catch (e) {
    if (e instanceof Refused) return { status: e.status };
    // Timeouts and network errors. The link itself is deliberately not logged.
    console.error("Listing link lookup failed:", e instanceof Error ? e.name : "unknown error");
    return { status: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** Counts this lookup against the caller's address. Only a keyed one-way hash of the address is stored. */
export async function consumeListingLookup(ip: string): Promise<"ok" | "limited" | "failed"> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) return "failed";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`listing-link:${ip}`));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const since = new Date(Date.now() - LOOKUP_WINDOW_MS).toISOString();
  // Expired rows are cleared as lookups arrive; there is no background job.
  await supabaseAdmin.from("listing_link_requests").delete().lt("requested_at", since);
  const recent = await supabaseAdmin.from("listing_link_requests").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("requested_at", since);
  if (recent.error) return "failed";
  if (!lookupAllowed(recent.count ?? 0)) return "limited";
  const inserted = await supabaseAdmin.from("listing_link_requests").insert({ ip_hash: hash });
  return inserted.error ? "failed" : "ok";
}
