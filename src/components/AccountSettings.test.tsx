import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AccountSettings } from "./AccountSettings";

const mocks = vi.hoisted(() => ({
  user: null as unknown,
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  sendLinkCode: vi.fn(),
}));
vi.mock("@/components/TripAuth", () => ({
  useTripAuth: () => ({ user: mocks.user, ready: true }),
  SignInPrompt: () => null,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mocks.sendLinkCode }));
vi.mock("@/lib/phone-auth.functions", () => ({ requestPhoneLinkCode: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  updateUser: (...args: unknown[]) => mocks.updateUser(...args),
  verifyOtp: (...args: unknown[]) => mocks.verifyOtp(...args),
} } }));

describe("AccountSettings", () => {
  beforeEach(() => {
    mocks.updateUser.mockReset();
    mocks.verifyOtp.mockReset();
    mocks.sendLinkCode.mockReset();
  });

  it("lets a phone-only account add and confirm an email", async () => {
    mocks.user = { id: "phone-user", phone: "+12025550125", phone_confirmed_at: "2026-01-01" };
    mocks.updateUser.mockResolvedValue({ error: null });
    render(<AccountSettings />);
    expect(screen.getByRole("heading", { name: "Add your email" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Add your phone" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email to link"), { target: { value: "person@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add email" }));
    await screen.findByText("Check person@example.com");
    expect(mocks.updateUser).toHaveBeenCalledWith({ email: "person@example.com" }, { emailRedirectTo: expect.stringMatching(/\/account$/) });
  });

  it("rejects an invalid linking email before updating the account", () => {
    mocks.user = { id: "phone-user", phone: "+12025550125", phone_confirmed_at: "2026-01-01" };
    render(<AccountSettings />);
    fireEvent.change(screen.getByLabelText("Email to link"), { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Add email" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address");
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("verifies an added phone with the phone-change code type", async () => {
    mocks.user = { id: "email-user", email: "person@example.com", email_confirmed_at: "2026-01-01" };
    mocks.sendLinkCode.mockResolvedValue({ ok: true });
    mocks.verifyOtp.mockResolvedValue({ error: null });
    render(<AccountSettings />);
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "2025550125" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify phone number" }));
    const input = await screen.findByLabelText("Phone verification code");
    expect(mocks.sendLinkCode).toHaveBeenCalledWith({ data: { phone: "+12025550125" } });
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm phone" }));
    await waitFor(() => expect(mocks.verifyOtp).toHaveBeenCalledWith({ phone: "+12025550125", token: "123456", type: "phone_change" }));
  });
});
