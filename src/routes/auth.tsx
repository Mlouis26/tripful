import { createFileRoute, Link } from "@tanstack/react-router";
import { SignInPrompt, useTripAuth } from "@/components/TripAuth";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Sign in to save your trips — Tripful" }, { name: "description", content: "Sign in to Tripful with an email link or Google to keep planning your group trips." }, { property: "og:title", content: "Sign in — Tripful" }, { property: "og:description", content: "Keep your trips and continue planning anytime." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: AuthPage,
});
function AuthPage() {
  const { user, ready, error } = useTripAuth();
  return <main className="mx-auto max-w-xl px-4 py-12">
    <h1 className="mb-6 text-3xl font-extrabold">Your next trip is waiting.</h1>
    {!ready ? <p role="status">Checking your sign-in…</p> : user ? <div className="space-y-4"><p role="status">{error ? "You're signed in, but your guest trips still need to be attached." : "You're signed in. Your guest trips are now attached to your account."}</p><Button asChild><Link to="/my-trips">Go to My trips</Link></Button></div> : <SignInPrompt heading="Sign in to Tripful" />}
    {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
    <Button asChild variant="link" className="mt-4 px-0"><Link to="/">Continue planning</Link></Button>
  </main>;
}