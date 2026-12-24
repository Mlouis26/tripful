import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, MessageSquareText } from "lucide-react";
import type { CountryCode } from "libphonenumber-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { TurnstileCaptcha } from "@/components/auth/TurnstileCaptcha";
import { formatPhoneInput, normalizePhone, phoneAuthError, phoneCountries, PHONE_CODE_HINT, phoneValidationError, RESEND_SECONDS, resendLabel, verificationCodeSchema } from "@/lib/phone";
import { requestPhoneSignInCode } from "@/lib/phone-auth.functions";

export function PhoneFields({ country, value, onCountry, onValue, disabled = false }: {
  country: CountryCode;
  value: string;
  onCountry: (country: CountryCode) => void;
  onValue: (value: string) => void;
  disabled?: boolean;
}) {
  return <div className="space-y-2">
    <div className="flex gap-2">
      <select aria-label="Country" className="h-11 w-[9.5rem] shrink-0 rounded-md border border-input bg-background px-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50" value={country} disabled={disabled} onChange={(event) => onCountry(event.target.value as CountryCode)}>
        {phoneCountries.map((item) => <option key={item.code} value={item.code}>{item.name} {item.dial}</option>)}
      </select>
      <Input aria-label="Phone number" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(555) 123-4567" className="h-11 min-w-0 flex-1" value={value} disabled={disabled} onChange={(event) => onValue(formatPhoneInput(event.target.value, country))} />
    </div>
    <p className="text-xs text-muted-foreground">We'll text you a one-time code. Message and data rates may apply.</p>
  </div>;
}

export function SixDigitCodeInput({ value, onChange, disabled = false, label = "6-digit code" }: { value: string; onChange: (value: string) => void; disabled?: boolean; label?: string }) {
  return <InputOTP aria-label={label} maxLength={6} inputMode="numeric" autoComplete="one-time-code" value={value} disabled={disabled} onChange={(next) => onChange(next.replace(/\D/g, "").slice(0, 6))} containerClassName="justify-center" className="text-lg">
    <InputOTPGroup className="gap-1.5">{Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index} className="size-10 rounded-md border text-lg sm:size-11" />)}</InputOTPGroup>
  </InputOTP>;
}

export function PhoneSignIn({ siteKey, beforeSignIn }: { siteKey: string; beforeSignIn?: () => Promise<void> }) {
  const sendPhoneCode = useServerFn(requestPhoneSignInCode);
  const [country, setCountry] = useState<CountryCode>("US");
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  useEffect(() => {
    if (stage !== "code") return;
    const timer = window.setInterval(() => setSeconds((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  async function requestCode(event?: FormEvent) {
    event?.preventDefault();
    const target = phone || normalizePhone(number, country);
    const validation = phone ? null : phoneValidationError(number, country);
    if (!target || validation) { setError(validation ?? "Enter a valid phone number."); return; }
    if (!captchaToken) { setError(siteKey ? "Complete the CAPTCHA before requesting a code." : "Phone sign-in needs CAPTCHA setup. Please use email or Google meanwhile."); return; }
    setBusy(true); setError(null);
    try {
      await beforeSignIn?.();
      const result = await sendPhoneCode({ data: { phone: target, captchaToken } });
      if (!result.ok) throw new Error(result.error);
      setPhone(target); setCode(""); setStage("code"); setSeconds(RESEND_SECONDS);
    } catch (caught) { setError(phoneAuthError(caught)); }
    finally {
      setCaptchaToken(null); setCaptchaReset((current) => current + 1); setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const parsed = verificationCodeSchema.safeParse(code);
    if (!parsed.success) { setError("Enter the 6-digit code."); return; }
    setBusy(true); setError(null);
    try {
      const { error: authError } = await supabase.auth.verifyOtp({ phone, token: parsed.data, type: "sms" });
      if (authError) throw authError;
    } catch (caught) { setError(phoneAuthError(caught)); }
    finally { setBusy(false); }
  }

  return <div className="mt-3">
    {stage === "phone" ? <form onSubmit={(event) => void requestCode(event)} className="space-y-3">
      <PhoneFields country={country} value={number} disabled={busy} onCountry={(next) => { setCountry(next); setNumber((current) => formatPhoneInput(current, next)); setError(null); }} onValue={(next) => { setNumber(next); setError(null); }} />
      <TurnstileCaptcha siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
      <Button type="submit" disabled={busy || !captchaToken} className="h-11 w-full"><MessageSquareText className="size-4" />{busy ? "Sending code…" : "Text me a sign-in code"}</Button>
    </form> : <form onSubmit={(event) => void verify(event)} className="space-y-4">
      <div className="text-center"><p className="font-semibold">Enter your 6-digit code</p><p className="mt-1 break-words text-sm text-muted-foreground">Sent to {phone}</p><p className="mt-1 text-xs text-muted-foreground">{PHONE_CODE_HINT}</p></div>
      <SixDigitCodeInput value={code} onChange={(next) => { setCode(next); setError(null); }} disabled={busy} />
      <Button type="submit" className="h-11 w-full" disabled={busy || code.length !== 6}>{busy ? "Checking code…" : "Verify and sign in"}</Button>
      <div className="space-y-2 border-t border-border pt-3">
        <TurnstileCaptcha siteKey={siteKey} resetKey={captchaReset} onToken={setCaptchaToken} />
        <Button type="button" variant="outline" className="h-10 w-full" disabled={busy || seconds > 0 || !captchaToken} onClick={() => void requestCode()}>{resendLabel(seconds)}</Button>
        <Button type="button" variant="ghost" className="h-9 w-full" disabled={busy} onClick={() => { setStage("phone"); setPhone(""); setCode(""); setError(null); setCaptchaReset((current) => current + 1); }}><ArrowLeft className="size-4" />Change phone number</Button>
      </div>
    </form>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </div>;
}
