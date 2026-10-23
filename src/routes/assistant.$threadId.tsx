import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AssistantBar, AssistantChat } from "@/components/AssistantChat";
import { ensureThread } from "@/lib/assistant/threads";
import { loadTripSnapshot } from "@/lib/trip-store";
import { describeTrip } from "@/lib/trip";

export const Route = createFileRoute("/assistant/$threadId")({
  head: () => ({
    meta: [
      { title: "Tripful assistant — chat about your group trip" },
      { name: "description", content: "Ask the Tripful assistant about your trip: stays, activities, the per-person split and what to change." },
      { property: "og:title", content: "Tripful assistant" },
      { property: "og:description", content: "Ask the Tripful assistant about your trip and how to make the plan work." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssistantThread,
});

function AssistantThread() {
  const { threadId } = Route.useParams();
  const [tripSummary, setTripSummary] = useState<string | undefined>();

  useEffect(() => {
    ensureThread(threadId);
    const trip = loadTripSnapshot();
    setTripSummary(trip ? describeTrip(trip) : undefined);
  }, [threadId]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4">
      <AssistantBar threadId={threadId} />
      <AssistantChat key={threadId} threadId={threadId} tripSummary={tripSummary} />
      <p className="pb-4 text-sm">
        <Link to="/" className="font-semibold text-primary underline-offset-4 hover:underline">
          Back to my trip
        </Link>
      </p>
    </main>
  );
}
