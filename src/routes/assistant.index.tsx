import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import assistantMark from "@/assets/assistant-mark.png";
import { Button } from "@/components/ui/button";
import { createThread, listThreads, type ThreadMeta } from "@/lib/assistant/threads";

export const Route = createFileRoute("/assistant/")({
  head: () => ({
    meta: [
      { title: "Tripful assistant — ask about your trip" },
      { name: "description", content: "Chat with the Tripful assistant about trip types, the cost split, share links and how to improve your plan." },
      { property: "og:title", content: "Tripful assistant" },
      { property: "og:description", content: "Ask the Tripful assistant how the planner, the cost split and share links work." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssistantIndex,
});

function AssistantIndex() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState<ThreadMeta[] | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const rows = listThreads();
    if (rows.length === 0) {
      navigate({ to: "/assistant/$threadId", params: { threadId: createThread().id }, replace: true });
      return;
    }
    setThreads(rows);
  }, [navigate]);

  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 py-10">
      <div className="flex items-center gap-3">
        <img src={assistantMark} alt="" width={816} height={816} loading="lazy" className="size-9" />
        <h1 className="font-display text-3xl font-extrabold">Tripful assistant</h1>
      </div>
      <p className="mt-2 text-muted-foreground">
        Ask how anything works — trip types, the per-person split, share links — or what to change about the trip you're planning.
      </p>

      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Your chats</h2>
        <Button
          variant="hero"
          size="sm"
          className="rounded-full"
          onClick={() => navigate({ to: "/assistant/$threadId", params: { threadId: createThread().id } })}
        >
          New chat
        </Button>
      </div>

      <ul className="mt-3 space-y-2">
        {(threads ?? []).map((t) => (
          <li key={t.id}>
            <Link
              to="/assistant/$threadId"
              params={{ threadId: t.id }}
              className="block rounded-2xl bg-card p-4 shadow-card transition hover:border-primary"
            >
              <span className="block font-semibold">{t.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {new Date(t.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {threads === null && <p className="mt-4 text-sm text-muted-foreground">Opening a chat…</p>}

      <p className="mt-8 text-sm">
        <Link to="/" className="font-semibold text-primary underline-offset-4 hover:underline">
          Back to my trip
        </Link>
      </p>
    </main>
  );
}
