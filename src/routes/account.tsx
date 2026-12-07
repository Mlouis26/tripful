import { createFileRoute } from "@tanstack/react-router";
import { AccountSettings } from "@/components/AccountSettings";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [
    { title: "Account settings — Tripful" },
    { name: "description", content: "Manage and verify your Tripful email and phone sign-in methods in one account." },
    { property: "og:title", content: "Account settings — Tripful" },
    { property: "og:description", content: "Connect email and phone sign-in to the same saved trips." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AccountSettings,
});
