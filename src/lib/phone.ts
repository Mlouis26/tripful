import { AsYouType, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { z } from "zod";

export const RESEND_SECONDS = 60;
export const PHONE_CODE_LIMIT = 3;
export const PHONE_CODE_WINDOW_MS = 60 * 60 * 1000;
/** Shown wherever a code is entered. A number over its limit gets the same screen as one that was texted, so nobody can probe a number. */
export const PHONE_CODE_HINT = "No text after a minute? Each number can get 3 codes an hour. Wait a while, then try again.";
export function phoneRequestAllowed(requestCount: number) { return requestCount < PHONE_CODE_LIMIT; }
export const verificationCodeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code.");
export const emailSchema = z.string().trim().email("Enter a valid email address.").max(255);

export const phoneCountries = [
  { code: "US", name: "United States", dial: "+1" },
  { code: "CA", name: "Canada", dial: "+1" },
  { code: "MX", name: "Mexico", dial: "+52" },
  { code: "GB", name: "United Kingdom", dial: "+44" },
  { code: "IE", name: "Ireland", dial: "+353" },
  { code: "FR", name: "France", dial: "+33" },
  { code: "DE", name: "Germany", dial: "+49" },
  { code: "ES", name: "Spain", dial: "+34" },
  { code: "IT", name: "Italy", dial: "+39" },
  { code: "NL", name: "Netherlands", dial: "+31" },
  { code: "AU", name: "Australia", dial: "+61" },
  { code: "NZ", name: "New Zealand", dial: "+64" },
  { code: "BR", name: "Brazil", dial: "+55" },
  { code: "JM", name: "Jamaica", dial: "+1" },
  { code: "DO", name: "Dominican Republic", dial: "+1" },
  { code: "PR", name: "Puerto Rico", dial: "+1" },
] satisfies ReadonlyArray<{ code: CountryCode; name: string; dial: string }>;

export function formatPhoneInput(value: string, country: CountryCode) {
  return new AsYouType(country).input(value.replace(/[^\d+]/g, ""));
}

export function normalizePhone(value: string, country: CountryCode) {
  const parsed = parsePhoneNumberFromString(value, country);
  return parsed?.isValid() ? parsed.number : null;
}

export function phoneValidationError(value: string, country: CountryCode) {
  if (!value.trim()) return "Enter your phone number.";
  return normalizePhone(value, country) ? null : "Enter a valid phone number for the selected country.";
}

export function resendLabel(seconds: number) {
  return seconds > 0 ? `Resend in ${seconds}s` : "Resend code";
}

export function phoneAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (lower.includes("per phone number per hour")) return message;
  if (lower.includes("expired")) return "That code has expired. Request a new code and try again.";
  if (lower.includes("token") || lower.includes("otp") || lower.includes("code")) {
    if (lower.includes("rate") || lower.includes("too many")) return "Too many code requests. Wait a little before trying again.";
    if (lower.includes("invalid") || lower.includes("incorrect") || lower.includes("wrong")) return "That code isn't right. Check the 6 digits and try again.";
  }
  if (lower.includes("captcha")) return "CAPTCHA verification failed. Complete it again before resending.";
  if (lower.includes("per phone number per hour")) return message;
  if (lower.includes("rate") || lower.includes("too many")) return "Too many code requests. Wait a little before trying again.";
  if (lower.includes("provider") || lower.includes("phone") && lower.includes("disabled")) return "Phone sign-in isn't enabled yet. Please use email or Google meanwhile.";
  return message;
}
