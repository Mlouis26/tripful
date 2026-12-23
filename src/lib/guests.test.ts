import { describe, expect, it } from "vitest";
import { checkGuest, formatUsPhone, groupSmsLink, headcount, inviteText, LIST_FULL_ERROR, MAX_GUESTS, NAME_TAKEN_ERROR, normalizeUsPhone, payerCount, perPersonShare, PHONE_ERROR, PHONE_TAKEN_ERROR, smsLink } from "./guests";

describe("guest phone numbers", () => {
  it("formats as the person types", () => {
    expect(formatUsPhone("5")).toBe("5");
    expect(formatUsPhone("5551")).toBe("(555) 1");
    expect(formatUsPhone("5551234")).toBe("(555) 123-4");
    expect(formatUsPhone("5551234567")).toBe("(555) 123-4567");
    expect(formatUsPhone("+1 555-123-4567")).toBe("(555) 123-4567");
  });
  it("is optional, but needs 10 digits when given", () => {
    expect(normalizeUsPhone("")).toEqual({ ok: true, phone: null });
    expect(normalizeUsPhone("   ")).toEqual({ ok: true, phone: null });
    expect(normalizeUsPhone("(555) 123-4567")).toEqual({ ok: true, phone: "+15551234567" });
    expect(normalizeUsPhone("1 555 123 4567")).toEqual({ ok: true, phone: "+15551234567" });
    expect(normalizeUsPhone("555123456")).toEqual({ ok: false, error: PHONE_ERROR });
    expect(normalizeUsPhone("55512345678")).toEqual({ ok: false, error: PHONE_ERROR });
  });
});

describe("guest list rules", () => {
  const list = [{ id: "a", name: "Jordan Lee", phone: "+15551234567" }, { id: "b", name: "Sam", phone: null }];
  it("trims names and accepts a guest with or without a number", () => {
    expect(checkGuest({ name: "  Riley   Park ", phone: "" }, list, "Moise")).toEqual({ ok: true, name: "Riley Park", phone: null });
    expect(checkGuest({ name: "Riley", phone: "555 987 6543" }, list, "Moise")).toEqual({ ok: true, name: "Riley", phone: "+15559876543" });
  });
  it("requires a name of at most 40 characters", () => {
    expect(checkGuest({ name: "   " }, list, "Moise")).toMatchObject({ ok: false, errors: { name: "Enter a name." } });
    expect(checkGuest({ name: "x".repeat(41) }, list, "Moise").ok).toBe(false);
    expect(checkGuest({ name: "x".repeat(40) }, list, "Moise").ok).toBe(true);
  });
  it("rejects duplicate names, ignoring case and spacing, including the organizer's", () => {
    expect(checkGuest({ name: " jordan  lee" }, list, "Moise")).toMatchObject({ ok: false, errors: { name: NAME_TAKEN_ERROR } });
    expect(checkGuest({ name: "MOISE" }, list, "Moise").ok).toBe(false);
  });
  it("rejects duplicate numbers however they are typed", () => {
    expect(checkGuest({ name: "Riley", phone: "+1 (555) 123-4567" }, list, "Moise")).toMatchObject({ ok: false, errors: { phone: PHONE_TAKEN_ERROR } });
  });
  it("lets a guest keep their own name and number when edited", () => {
    expect(checkGuest({ name: "Jordan Lee", phone: "5551234567" }, list, "Moise", "a")).toEqual({ ok: true, name: "Jordan Lee", phone: "+15551234567" });
    expect(checkGuest({ name: "Sam", phone: "" }, list, "Moise", "a")).toMatchObject({ ok: false, errors: { name: NAME_TAKEN_ERROR } });
  });
  it("stops at 50 guests", () => {
    const full = Array.from({ length: MAX_GUESTS }, (_, i) => ({ id: `g${i}`, name: `Guest ${i}`, phone: null }));
    expect(checkGuest({ name: "One more" }, full.slice(0, MAX_GUESTS - 1), "Moise").ok).toBe(true);
    expect(checkGuest({ name: "One more" }, full, "Moise")).toMatchObject({ ok: false, errors: { list: LIST_FULL_ERROR } });
    // Editing someone already on a full list is still allowed.
    expect(checkGuest({ name: "Renamed" }, full, "Moise", "g3").ok).toBe(true);
  });
});

describe("headcount and the cost split", () => {
  it("counts the organizer plus every guest", () => {
    expect(headcount([])).toBe(1);
    expect(headcount(["a", "b", "c", "d"])).toBe(5);
  });
  it("splits $1,000 between 5 people with 1 covered as $250 each", () => {
    expect(perPersonShare(1000, 5, 1)).toBe(250);
  });
  it("splits evenly when nobody is covered", () => {
    expect(perPersonShare(1000, 5, 0)).toBe(200);
  });
  it("always leaves at least one person paying", () => {
    expect(payerCount(5, 4)).toBe(1);
    expect(payerCount(5, 9)).toBe(1);
    expect(perPersonShare(1000, 3, 3)).toBe(1000);
  });
});

describe("invite texts", () => {
  const body = inviteText("Austin, TX", "https://tripful.lovable.app/group/abc");
  it("puts the invite link in the message", () => {
    expect(body).toContain("https://tripful.lovable.app/group/abc");
    expect(body).toContain("Austin, TX");
  });
  it("opens a text to one guest", () => {
    expect(smsLink("+15551234567", "Hi there")).toBe("sms:+15551234567?&body=Hi%20there");
  });
  it("opens one group text to everyone with a number", () => {
    expect(groupSmsLink(["+15551234567", "+15559876543", "+15551234567"], "Hi", false)).toBe("sms:+15551234567,+15559876543?body=Hi");
    expect(groupSmsLink(["+15551234567", "+15559876543"], "Hi", true)).toBe("sms:/open?addresses=+15551234567,+15559876543&body=Hi");
  });
});
