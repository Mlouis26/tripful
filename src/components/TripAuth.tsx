import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useServerFn } from "@tanstack/react-start";
import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogIn, LogOut, Luggage, Mail, Phone, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { claimGuestTrips } from "@/lib/persistence.functions";
import { guestToken, setActiveTripId } from "@/lib/persistence";
import { clearTripSnapshot } from "@/lib/trip-store";
import { getPhoneAuthConfig } from "@/lib/phone-auth.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneSignIn } from "@/components/auth/PhoneSignIn";

const AuthContext = createContext<{ user: User | null; ready: boolean; error: string | null }>({ user: null, ready: false, error: null });
export function useTripAuth() { return useContext(AuthContext); }

export function TripAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claim = useServerFn(claimGuestTrips);
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    let alive = true;
    let sequence = 0;
    async function sync(event?: string) {
      const current = ++sequence;
      const { data } = await supabase.auth.getUser();
      if (!alive || current !== sequence) return;
      if (data.user) {
        try { await claim({ data: { token: guestToken() } }); if (alive) setError(null); }
        catch { if (alive) setError("Your guest trips couldn't be attached yet. Try saving again."); }
      }
      if (!alive || current !== sequence) return;
      setUser(data.user); setReady(true);
      if (event) { void router.invalidate(); if (event !== "SIGNED_OUT") void queryClient.invalidateQueries(); }
    }
    void sync();
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      if (event === "SIGNED_OUT") { setActiveTripId(null); clearTripSnapshot(); }
      // Do not call Auth inside its own locked callback.
      setTimeout(() => { void sync(event); }, 0);
    });
    return () => { alive = false; subscription.subscription.unsubscribe(); };
  }, [claim, router, queryClient]);
  return <AuthContext.Provider value={{ user, ready, error }}>{children}</AuthContext.Provider>;
}

export function AccountHeader() {
  const { user, ready } = useTripAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  async function signOut() {
    await queryClient.cancelQueries(); queryClient.clear();
    await supabase.auth.signOut();
    await router.navigate({ to: "/auth", replace: true });
  }
  return <nav aria-label="Account" className="mx-auto flex max-w-5xl items-center justify-between gap-2 border-b border-border px-4 py-3">
    <Button asChild variant="ghost" className="px-0 text-lg font-extrabold"><Link to="/">Tripful</Link></Button>
    {ready && <div className="flex items-center gap-1">
      {user ? <><Button asChild variant="ghost"><Link to="/my-trips"><Luggage className="size-4" />My trips</Link></Button><Button asChild variant="ghost" size="icon" aria-label="Account settings" title="Account settings"><Link to="/account"><Settings className="size-4" /></Link></Button><Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}><LogOut className="size-4" /></Button></> : <Button asChild variant="ghost"><Link to="/auth"><LogIn className="size-4" />Sign in</Link></Button>}
    </div>}
  </nav>;
}

export function SignInPrompt({ heading = "Save your trip so you can come back to it", beforeSignIn }: { heading?: string; beforeSignIn?: () => Promise<void> }) {
  const { user, ready } = useTripAuth();
  const phoneConfig = useServerFn(getPhoneAuthConfig);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState("");
  const [method, setMethod] = useState("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void phoneConfig().then((config) => { if (active) setTurnstileSiteKey(config.turnstileSiteKey); }).catch(() => {});
    return () => { active = false; };
  }, [phoneConfig]);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await beforeSignIn?.();
      const { error: authError } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/auth` } });
      if (authError) throw authError;
      setSent(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send your sign-in link."); }
    finally { setBusy(false); }
  }
  async function google() {
    setBusy(true); setError(null);
    try {
      await beforeSignIn?.();
      const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/auth` });
      if (result.error) throw result.error;
      if (result.redirected) return;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not sign in with Google."); }
    finally { setBusy(false); }
  }
  if (!ready || user) return null;
  return <section className="border-y border-border bg-secondary/40 px-4 py-5">
    <h2 className="text-lg font-bold">{heading}</h2>
    <Tabs value={method} onValueChange={(value) => { setMethod(value); setError(null); }} className="mt-4">
      <TabsList aria-label="Sign-in method" className="grid h-11 w-full grid-cols-2">
        <TabsTrigger value="email" className="h-9"><Mail className="size-4" />Email</TabsTrigger>
        <TabsTrigger value="phone" className="h-9"><Phone className="size-4" />Phone</TabsTrigger>
      </TabsList>
      <TabsContent value="email">
        {sent ? <p role="status" className="mt-3 text-sm">Check your email for your sign-in link. Your trip stays saved in this browser meanwhile.</p> : <form onSubmit={send} className="mt-3 flex flex-wrap gap-2">
          <Input aria-label="Email address" type="email" autoComplete="email" required placeholder="Your email address" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 min-w-0 flex-1 basis-48" />
          <Button type="submit" disabled={busy} className="h-11"><Mail className="size-4" />Email me a sign-in link</Button>
        </form>}
      </TabsContent>
      <TabsContent value="phone"><PhoneSignIn siteKey={turnstileSiteKey} {...(beforeSignIn ? { beforeSignIn } : {})} /></TabsContent>
    </Tabs>
    <Button type="button" variant="outline" disabled={busy} onClick={() => void google()} className="google-sign-in mt-4 h-11 gap-2.5 px-3 text-sm font-medium">
      <svg aria-hidden="true" className="size-[18px] shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
      Continue with Google
    </Button>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </section>;
}
