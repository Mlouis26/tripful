import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneSignIn } from "./PhoneSignIn";

const sendCode = vi.fn();
const verifyOtp = vi.fn();
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => sendCode }));
vi.mock("@/lib/phone-auth.functions", () => ({ requestPhoneSignInCode: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { verifyOtp: (...args: unknown[]) => verifyOtp(...args) } } }));
vi.mock("@/components/auth/TurnstileCaptcha", () => ({
  turnstileSiteKey: "test-site-key",
  TurnstileCaptcha: ({ onToken }: { onToken: (token: string | null) => void }) => <button type="button" onClick={() => onToken("captcha-token")}>Complete CAPTCHA</button>,
}));

describe("PhoneSignIn", () => {
  beforeEach(() => {
    sendCode.mockReset();
    verifyOtp.mockReset();
  });

  it("rejects an invalid number before requesting a code", () => {
    render(<PhoneSignIn siteKey="test-site-key" />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a sign-in code" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid phone number");
    expect(sendCode).not.toHaveBeenCalled();
  });

  it("sends a formatted number with CAPTCHA and starts a 60-second resend wait", async () => {
    sendCode.mockResolvedValue({ ok: true });
    render(<PhoneSignIn siteKey="test-site-key" />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "2025550125" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a sign-in code" }));
    await screen.findByText("Enter your 6-digit code");
    expect(sendCode).toHaveBeenCalledWith({ data: { phone: "+12025550125", captchaToken: "captcha-token" } });
    expect(screen.getByRole("button", { name: "Resend in 60s" })).toBeDisabled();
    expect(screen.getByLabelText("6-digit code")).toBeVisible();
  });

  it("shows a clear expired-code error and preserves the entered code for correction", async () => {
    sendCode.mockResolvedValue({ ok: true });
    verifyOtp.mockResolvedValue({ error: new Error("Token has expired or is invalid") });
    render(<PhoneSignIn siteKey="test-site-key" />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "2025550125" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a sign-in code" }));
    const input = await screen.findByLabelText("6-digit code");
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => expect(verifyOtp).toHaveBeenCalledWith({ phone: "+12025550125", token: "123456", type: "sms" }));
    expect(screen.getByRole("alert")).toHaveTextContent("code has expired");
    expect(input).toHaveValue("123456");
  });

  it("shows the same code screen, with the limit hint, whether or not a text went out", async () => {
    sendCode.mockResolvedValue({ ok: true });
    render(<PhoneSignIn siteKey="test-site-key" />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "2025550125" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a sign-in code" }));
    expect(await screen.findByText(/Each number can get 3 codes an hour/)).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("surfaces the three-per-hour request limit", async () => {
    sendCode.mockResolvedValue({ ok: false, error: "Too many code requests. You can request 3 codes per phone number per hour." });
    render(<PhoneSignIn siteKey="test-site-key" />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "2025550125" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete CAPTCHA" }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a sign-in code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("3 codes per phone number per hour");
  });
});
