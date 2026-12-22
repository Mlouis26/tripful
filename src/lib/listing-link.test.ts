import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LOOKUP_LIMIT, canonicalLink, dateRangeLabel, fillListingForm, hasFacts, isBlockedAddress, linkDatesWarning, linkQuery, listingSite,
  lookupAllowed, lookupMessage, parseListingPage,
} from "./listing-link";
import type { ListingForm } from "./trip";

// Saved copies of real pages (trimmed); no test touches the network.
const sample = (name: string) => readFileSync(path.resolve(__dirname, "__fixtures__", name), "utf8");
const empty: ListingForm = { url: "", name: "", price: "", priceType: "night", bedrooms: "", beds: "" };
const trip = { checkIn: "2027-01-13", checkOut: "2027-01-16" };

describe("which links may be read", () => {
  it("accepts https Airbnb, Vrbo and Booking.com links", () => {
    expect(listingSite("https://www.airbnb.com/rooms/1462311")).toBe("Airbnb");
    expect(listingSite("https://airbnb.co.uk/rooms/1")).toBe("Airbnb");
    expect(listingSite("https://es.airbnb.com/rooms/1")).toBe("Airbnb");
    expect(listingSite(" https://www.vrbo.com/3656342ha ")).toBe("Vrbo");
    expect(listingSite("https://www.booking.com/hotel/us/the-driskill.html")).toBe("Booking.com");
  });

  it("refuses everything else", () => {
    for (const url of [
      "http://www.airbnb.com/rooms/1", "https://airbnb.com.evil.io/rooms/1", "https://airbnb.evil.io/rooms/1", "https://evil.io/?u=airbnb.com",
      "https://notvrbo.com/1", "https://vrbo.com.evil.io/1", "https://booking.com@evil.io/hotel", "https://user:pw@www.booking.com/hotel",
      "https://www.vrbo.com:8443/1", "https://127.0.0.1/", "https://localhost/", "ftp://www.vrbo.com/1", "javascript:alert(1)", "not a link", "",
    ]) expect(listingSite(url), url).toBeNull();
  });

  it("blocks private, loopback, link-local and other non-public addresses", () => {
    for (const ip of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
      "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2001:db8::1",
      "not-an-ip", "1.2.3", "999.1.1.1", "",
    ]) expect(isBlockedAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "104.18.32.7", "2606:4700::6810:2007", "::ffff:8.8.8.8"]) expect(isBlockedAddress(ip), ip).toBe(false);
  });
});

describe("what the link itself says", () => {
  it("reads dates and guests from each site's link", () => {
    expect(linkQuery("https://www.airbnb.com/rooms/1?check_in=2027-01-13&check_out=2027-01-16&adults=4")).toEqual({ checkIn: "2027-01-13", checkOut: "2027-01-16", guests: 4 });
    expect(linkQuery("https://www.vrbo.com/1?chkin=2027-01-13&chkout=2027-01-16&adults=2")).toEqual({ checkIn: "2027-01-13", checkOut: "2027-01-16", guests: 2 });
    expect(linkQuery("https://www.booking.com/hotel/x.html?checkin=2027-01-13&checkout=2027-01-16&group_adults=6")).toEqual({ checkIn: "2027-01-13", checkOut: "2027-01-16", guests: 6 });
    expect(linkQuery("https://www.airbnb.com/rooms/1?guests=3")).toEqual({ guests: 3 });
  });

  it("ignores missing or malformed values instead of guessing", () => {
    expect(linkQuery("https://www.airbnb.com/rooms/1")).toEqual({});
    expect(linkQuery("https://www.airbnb.com/rooms/1?check_in=13/01/2027&check_out=soon&adults=lots")).toEqual({});
    expect(linkQuery("nonsense")).toEqual({});
  });

  it("warns when the link's dates differ from the trip", () => {
    expect(linkDatesWarning("https://www.airbnb.com/rooms/1?check_in=2027-02-05&check_out=2027-02-08", trip))
      .toBe("This link is for Feb 5 – Feb 8, 2027; your trip is Jan 13 – Jan 16, 2027. Check that the price covers your dates.");
    expect(linkDatesWarning("https://www.airbnb.com/rooms/1?check_in=2027-01-13&check_out=2027-01-16", trip)).toBeNull();
    expect(linkDatesWarning("https://www.airbnb.com/rooms/1", trip)).toBeNull();
    expect(linkDatesWarning("https://www.airbnb.com/rooms/1?check_in=2027-02-05", trip)).toBeNull();
    expect(dateRangeLabel("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 – Jan 2, 2027");
  });
});

describe("reading a saved listing page", () => {
  it("Airbnb: finds the name, bedrooms and beds, and no price", () => {
    expect(parseListingPage(sample("airbnb-listing.html"), "https://www.airbnb.com/rooms/1462311"))
      .toEqual({ name: "The Austin Texas House South Congress Stay and Enjoy", bedrooms: 1, beds: 1 });
    expect(parseListingPage(sample("airbnb-listing-2.html"), "https://www.airbnb.com/rooms/15617401?check_in=2027-01-13&check_out=2027-01-16&adults=2"))
      .toEqual({ name: "Cute Austin Home with Fenced Yard!", bedrooms: 1, beds: 1 });
  });

  it("Airbnb: still works from the preview tags alone, and reads a studio as 0 bedrooms", () => {
    const html = `<meta property="og:title" content="Rental unit in Austin · ★4.8 · Studio · 2 beds · 1 bath"/><meta content="Sunny &amp; quiet &#39;loft&#39;" property="og:description"/>`;
    expect(parseListingPage(html, "https://www.airbnb.com/rooms/1")).toEqual({ name: "Sunny & quiet 'loft'", bedrooms: 0, beds: 2 });
  });

  it("Vrbo: finds only the name", () => {
    expect(parseListingPage(sample("vrbo-listing.html"), "https://www.vrbo.com/3656342ha")).toEqual({ name: "BEAUTIFUL DOWNTOWN HOUSE IN QUAINT HISTORIC NEIGHBORHOOD" });
  });

  it("Vrbo: a link with dates has no preview tags, only a pointer to the plain listing page", () => {
    const url = "https://www.vrbo.com/4120527?chkin=2027-01-13&chkout=2027-01-16&adults=4";
    const html = sample("vrbo-listing-with-dates.html");
    expect(hasFacts(parseListingPage(html, url))).toBe(false);
    expect(canonicalLink(html, url)).toBe("https://www.vrbo.com/4120527");
    expect(canonicalLink(html, "https://www.vrbo.com/4120527")).toBeNull();
    expect(canonicalLink(`<link rel="canonical" href="https://evil.io/x"/>`, url)).toBeNull();
    expect(canonicalLink(`<link rel="canonical" href="https://www.airbnb.com/rooms/1"/>`, url)).toBeNull();
  });

  it("Booking.com: the bot-check page it answers with yields nothing", () => {
    expect(parseListingPage(sample("booking-blocked.html"), "https://www.booking.com/hotel/us/the-driskill.html")).toEqual({});
  });

  it("Booking.com-shaped sample: takes the name and never turns a price sentence into a number", () => {
    const facts = parseListingPage(sample("booking-listing-sample.html"), "https://www.booking.com/hotel/us/sample.html?checkin=2027-01-13&checkout=2027-01-16");
    expect(facts).toEqual({ name: "Sample Riverside Hotel" });
  });

  it("fills a price only when it is in USD, has a unit and the link carries dates", () => {
    const page = (offer: object) => `<script type="application/ld+json">${JSON.stringify({ "@type": "VacationRental", name: "Lake house", numberOfBedrooms: 3, bed: [{ "@type": "BedDetails", numberOfBeds: 2 }, { "@type": "BedDetails", numberOfBeds: 1 }], offers: offer })}</script>`;
    const dated = "https://www.vrbo.com/1?chkin=2027-01-13&chkout=2027-01-16";
    const nightly = { "@type": "Offer", priceSpecification: { "@type": "UnitPriceSpecification", price: 250, priceCurrency: "USD", unitCode: "DAY" } };
    expect(parseListingPage(page(nightly), dated)).toEqual({ name: "Lake house", bedrooms: 3, beds: 3, price: { amount: 250, per: "night" } });
    expect(parseListingPage(page(nightly), "https://www.vrbo.com/1").price).toBeUndefined();
    expect(parseListingPage(page({ "@type": "Offer", price: 250, priceCurrency: "USD" }), dated).price).toBeUndefined();
    expect(parseListingPage(page({ "@type": "Offer", priceSpecification: { price: 250, priceCurrency: "EUR", unitCode: "DAY" } }), dated).price).toBeUndefined();
    expect(parseListingPage(page({ "@type": "Offer", priceSpecification: { price: "from 250", priceCurrency: "USD", unitCode: "DAY" } }), dated).price).toBeUndefined();
  });

  it("returns nothing for pages without usable details", () => {
    expect(parseListingPage("", "https://www.airbnb.com/rooms/1")).toEqual({});
    expect(parseListingPage(`<script type="application/ld+json">{ broken</script><meta property="og:title" content="">`, "https://www.airbnb.com/rooms/1")).toEqual({});
    expect(parseListingPage(`<script type="application/ld+json">{"@type":"Hotel","name":"X","numberOfBedrooms":"several","numberOfBeds":0}</script>`, "https://www.booking.com/hotel/x.html")).toEqual({ name: "X" });
  });
});

describe("filling the form", () => {
  it("fills only empty fields and reports which", () => {
    const facts = { name: "Lake house", bedrooms: 3, beds: 4 };
    expect(fillListingForm({ ...empty, url: "https://www.airbnb.com/rooms/1" }, facts)).toEqual({
      form: { url: "https://www.airbnb.com/rooms/1", name: "Lake house", price: "", priceType: "night", bedrooms: "3", beds: "4" }, filled: ["name", "bedrooms", "beds"],
    });
    const typed = { ...empty, name: "My name for it", beds: "6", price: "400", priceType: "total" as const };
    expect(fillListingForm(typed, { ...facts, price: { amount: 250, per: "night" } })).toEqual({ form: { ...typed, bedrooms: "3" }, filled: ["bedrooms"] });
    expect(fillListingForm(empty, { price: { amount: 900, per: "total" } })).toEqual({ form: { ...empty, price: "900", priceType: "total" }, filled: ["price"] });
    expect(fillListingForm(empty, {})).toEqual({ form: empty, filled: [] });
  });

  it("says what was filled and what is still needed", () => {
    const facts = { name: "Lake house", bedrooms: 3, beds: 4 };
    const form = { ...empty, name: "Lake house", bedrooms: "3", beds: "4" };
    expect(lookupMessage({ status: "ok", facts }, "Airbnb", ["name", "bedrooms", "beds"], form)).toBe("Filled in: name, bedrooms, beds. Still needed: price. Copy the price from the listing page.");
    expect(lookupMessage({ status: "ok", facts: { name: "Cabin" } }, "Vrbo", ["name"], { ...empty, name: "Cabin" })).toBe("Filled in: name. Still needed: price, bedrooms, beds. Copy the price from the listing page.");
  });

  it("uses one plain message for blocked, failed or empty lookups and keeps the limit warning", () => {
    const unavailable = "We can't read details from this site. Enter them below from the listing page.";
    expect(lookupMessage({ status: "blocked" }, "Booking.com", [], empty)).toBe(unavailable);
    expect(lookupMessage({ status: "failed" }, "Airbnb", [], empty)).toBe(unavailable);
    expect(lookupMessage({ status: "nothing" }, "Vrbo", [], empty)).toBe(unavailable);
    expect(lookupMessage({ status: "limited" }, "Vrbo", [], empty)).toContain("Wait a few minutes");
  });

  it("allows a modest number of lookups per window", () => {
    expect(lookupAllowed(0)).toBe(true);
    expect(lookupAllowed(LOOKUP_LIMIT - 1)).toBe(true);
    expect(lookupAllowed(LOOKUP_LIMIT)).toBe(false);
  });
});
