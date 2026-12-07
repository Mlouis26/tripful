import { describe, expect, it } from "vitest";
import { emailSchema, formatPhoneInput, normalizePhone, phoneAuthError, phoneRequestAllowed, phoneValidationError, RESEND_SECONDS, resendLabel, verificationCodeSchema } from "./phone";

describe("phone authentication", () => {
  it("defaults to US-style formatting and normalizes a valid US number", () => {
    const formatted = formatPhoneInput("2025550125", "US");
    expect(formatted).toBe("(202) 555-0125");
    expect(normalizePhone(formatted, "US")).toBe("+12025550125");
  });
  it("validates against the selected country", () => {
    expect(phoneValidationError("020 7946 0018", "GB")).toBeNull();
    expect(normalizePhone("020 7946 0018", "GB")).toBe("+442079460018");
    expect(phoneValidationError("123", "US")).toBe("Enter a valid phone number for the selected country.");
  });
  it("requires exactly six numeric digits", () => {
    expect(verificationCodeSchema.safeParse("123456").success).toBe(true);
    expect(verificationCodeSchema.safeParse("12345").success).toBe(false);
    expect(verificationCodeSchema.safeParse("12345a").success).toBe(false);
  });
  it("starts resend at 60 seconds and reports the remaining wait", () => {
    expect(RESEND_SECONDS).toBe(60);
    expect(resendLabel(60)).toBe("Resend in 60s");
    expect(resendLabel(0)).toBe("Resend code");
  });
  it("allows three rolling-hour requests and rejects the fourth", () => {
    expect(phoneRequestAllowed(0)).toBe(true);
    expect(phoneRequestAllowed(2)).toBe(true);
    expect(phoneRequestAllowed(3)).toBe(false);
  });
  it("distinguishes expired and incorrect codes", () => {
    expect(phoneAuthError(new Error("Token has expired"))).toContain("expired");
    expect(phoneAuthError(new Error("Invalid OTP"))).toContain("isn't right");
  });
  it("validates an email before linking it", () => {
    expect(emailSchema.safeParse("person@example.com").success).toBe(true);
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });
});
