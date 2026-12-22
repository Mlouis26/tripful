import { createFileRoute } from "@tanstack/react-router";
import { handleChat } from "@/lib/chat.server";
import { chatCaller } from "@/lib/chat-auth.server";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Checked here because a page guard does not protect this address.
        if (!(await chatCaller(request))) {
          return Response.json({ error: "Sign in to use the assistant." }, { status: 401, headers: { "Cache-Control": "no-store" } });
        }
        return handleChat({ request });
      },
    },
  },
});
