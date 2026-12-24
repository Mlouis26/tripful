import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, Mail, Phone } from "lucide-react";
import type { CountryCode } from "libphonenumber-js";
import { supabase } from "@/integrations/supabase/client";
import { useTripAuth, SignInPrompt } from "@/components/TripAuth";
import { PhoneFields, SixDigitCodeInput } from "@/components/auth/PhoneSignIn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emailSchema, formatPhoneInput, normalizePhone, phoneAuthError, PHONE_CODE_HINT, phoneValidationError, RESEND_SECONDS, resendLabel, verificationCodeSchema } from "@/lib/phone";
import { requestPhoneLinkCode } from "@/lib/phone-auth.functions";

function AddEmail() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) { setError("Enter a valid email address."); return; }
    setBusy(true); setError(null);
    try {
      const { error: authError } = await supabase.auth.updateUser({ email: parsed.data }, { emailRedirectTo: `${window.location.origin}/account` });
      if (authError) throw authError;
      setSent(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not add your email."); }
    finally { setBusy(false); }
  }
  if (sent) return <div className="mt-3 rounded-md bg-secondary p-3 text-sm" role="status"><p className="font-semibold">Check {email.trim()}</p><p className="mt-1 text-muted-foreground">Follow every confirmation link you receive. Once verified, email sign-in will open this same account and its saved trips.</p></div>;
  return <form noValidate onSubmit={(event) => void submit(event)} className="mt-3 space-y-2">
    <div className="flex flex-col gap-2 sm:flex-row"><Input aria-label="Email to link" type="email" autoComplete="email" placeholder="you@example.com" className="h-11" value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setError(null); }} /><Button type="submit" className="h-11" disabled={busy}>{busy ? "Sending…" : "Add email"}</Button></div>
    <p className="text-xs text-muted-foreground">You'll confirm the address before it becomes a sign-in method.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}

function AddPhone() {
  const sendPhoneCode = useServerFn(requestPhoneLinkCode);
  const [country, setCountry] = useState<CountryCode>("US");
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setBusy(true); setError(null);
    try {
      const result = await sendPhoneCode({ data: { phone: target } });
      if (!result.ok) throw new Error(result.error);
      setPhone(target); setCode(""); setStage("code"); setSeconds(RESEND_SECONDS);
    } catch (caught) { setError(phoneAuthError(caught)); }
    finally { setBusy(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault();
    const parsed = verificationCodeSchema.safeParse(code);
    if (!parsed.success) { setError("Enter the 6-digit code."); return; }
    setBusy(true); setError(null);
    try {
      const { error: authError } = await supabase.auth.verifyOtp({ phone, token: parsed.data, type: "phone_change" });
      if (authError) throw authError;
    } catch (caught) { setError(phoneAuthError(caught)); }
    finally { setBusy(false); }
  }

  return <div className="mt-3">
    {stage === "phone" ? <form onSubmit={(event) => void requestCode(event)} className="space-y-3">
      <PhoneFields country={country} value={number} disabled={busy} onCountry={(next) => { setCountry(next); setNumber((current) => formatPhoneInput(current, next)); setError(null); }} onValue={(next) => { setNumber(next); setError(null); }} />
      <Button type="submit" className="h-11" disabled={busy}>{busy ? "Sending code…" : "Verify phone number"}</Button>
    </form> : <form onSubmit={(event) => void verify(event)} className="space-y-3">
      <p className="text-sm text-muted-foreground">Enter the 6-digit code sent to <span className="font-medium text-foreground">{phone}</span>.</p>
      <p className="text-xs text-muted-foreground">{PHONE_CODE_HINT}</p>
      <SixDigitCodeInput value={code} onChange={(next) => { setCode(next); setError(null); }} disabled={busy} label="Phone verification code" />
      <div className="flex flex-wrap gap-2"><Button type="submit" className="h-10" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Confirm phone"}</Button><Button type="button" variant="outline" className="h-10" disabled={busy || seconds > 0} onClick={() => void requestCode()}>{resendLabel(seconds)}</Button></div>
      <Button type="button" variant="ghost" className="h-8 px-0" disabled={busy} onClick={() => { setStage("phone"); setPhone(""); setCode(""); setError(null); }}><ArrowLeft className="size-4" />Change phone number</Button>
    </form>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </div>;
}

export function AccountSettings() {
  const { user, ready } = useTripAuth();
  if (!ready) return <main className="mx-auto max-w-xl px-4 py-12"><p role="status">Checking your sign-in…</p></main>;
  if (!user) return <main className="mx-auto max-w-xl px-4 py-12"><h1 className="mb-6 text-3xl font-extrabold">Account settings</h1><SignInPrompt heading="Sign in to manage your account" /></main>;
  const googleConnected = user.identities?.some((identity) => identity.provider === "google") ?? false;
  return <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
    <p className="text-sm text-muted-foreground">One account, all your trips</p>
    <h1 className="mt-1 text-4xl font-extrabold">Account settings</h1>
    <p className="mt-3 text-muted-foreground">Add and verify both methods so email and phone sign-in open the same account and saved trips.</p>

    <section aria-labelledby="sign-in-methods" className="mt-8 rounded-lg border border-border bg-card p-5">
      <h2 id="sign-in-methods" className="text-xl font-bold">Your sign-in methods</h2>
      <div className="mt-4 divide-y divide-border">
        <div className="flex items-center gap-3 py-3 first:pt-0"><Mail className="size-5 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="font-medium">Email</p><p className="break-words text-sm text-muted-foreground">{user.email || "Not added"}</p></div>{user.email && <Badge variant="secondary"><Check className="mr-1 size-3" />{user.email_confirmed_at ? "Verified" : "Pending"}</Badge>}</div>
        <div className="flex items-center gap-3 py-3"><Phone className="size-5 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="font-medium">Phone</p><p className="break-words text-sm text-muted-foreground">{user.phone || "Not added"}</p></div>{user.phone && <Badge variant="secondary"><Check className="mr-1 size-3" />{user.phone_confirmed_at ? "Verified" : "Pending"}</Badge>}</div>
      </div>
      {googleConnected && <p className="mt-3 text-sm text-muted-foreground">Google sign-in is also connected.</p>}
    </section>

    {!user.email && <section aria-labelledby="add-email" className="mt-5 rounded-lg border border-border bg-card p-5"><h2 id="add-email" className="text-lg font-bold">Add your email</h2><AddEmail /></section>}
    {!user.phone && <section aria-labelledby="add-phone" className="mt-5 rounded-lg border border-border bg-card p-5"><h2 id="add-phone" className="text-lg font-bold">Add your phone</h2><AddPhone /></section>}
    {user.email && user.phone && <p className="mt-5 rounded-md bg-secondary p-4 text-sm" role="status">Email and phone are connected to this account. Your saved trips are available with either sign-in method.</p>}
    <div className="mt-6 flex flex-wrap gap-2"><Button asChild><Link to="/my-trips">Go to My trips</Link></Button><Button asChild variant="outline"><Link to="/">Plan a trip</Link></Button></div>
  </main>;
}
