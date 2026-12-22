import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowLeft, MessageSquarePlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import assistantMark from "@/assets/assistant-mark.png";
import { Button } from "@/components/ui/button";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { SignInPrompt, useTripAuth } from "@/components/TripAuth";
import { supabase } from "@/integrations/supabase/client";
import { createThread, touchThread } from "@/lib/assistant/threads";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["How does the per-person split work?", "What's in my total?", "How do I share this trip?"];

export function AssistantChat({ threadId, tripSummary }: { threadId: string; tripSummary?: string | undefined }) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<UIMessage>({
        api: "/api/chat",
        // The server only answers signed-in people, so each request carries the current sign-in.
        headers: async (): Promise<Record<string, string>> => {
          const { data } = await supabase.auth.getSession();
          const token = data.session?.access_token;
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        body: { threadId, ...(tripSummary ? { trip: tripSummary } : {}) },
      }),
    [threadId, tripSummary],
  );
  const { messages, sendMessage, status, error, stop } = useChat<UIMessage>({ id: threadId, transport });
  const [text, setText] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const { user, ready } = useTripAuth();
  const signedOut = ready && !user;

  const send = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || busy || !user) return;
    setText("");
    void sendMessage({ text: trimmed });
  };

  // Name the thread after the first question, once per turn rather than per token.
  const turn = messages.length;
  useEffect(() => {
    const first = messages.find((m) => m.role === "user");
    const asked = first?.parts.filter((p) => p.type === "text").map((p) => p.text).join(" ").trim();
    if (asked) touchThread(threadId, asked.slice(0, 60));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, threadId]);

  useEffect(() => {
    if (!busy && user) textarea.current?.focus();
  }, [busy, user]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent className="gap-6 py-6">
          {messages.length === 0 && (
            <ConversationEmptyState
              icon={<img src={assistantMark} alt="" width={816} height={816} loading="lazy" className="mx-auto size-14" />}
              title="Ask Tripful"
              description={signedOut ? "Sign in below to ask how the app works, what's in your total, or how to make the plan cheaper." : "How the app works, what's in your total, or how to make the plan cheaper."}
            >
              {!signedOut && <div className="mt-2 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} type="button" variant="outline" size="sm" className="rounded-full" disabled={!user} onClick={() => send(s)}>
                    {s}
                  </Button>
                ))}
              </div>}
            </ConversationEmptyState>
          )}

          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.parts.map((part, i) => {
                  if (part.type === "text") return <MessageResponse key={i}>{part.text}</MessageResponse>;
                  if (part.type === "reasoning" && part.text)
                    return (
                      <details key={i} className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Thinking</summary>
                        <p className="mt-1 whitespace-pre-wrap">{part.text}</p>
                      </details>
                    );
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}

          {status === "submitted" && (
            <div className="pl-1 text-sm">
              <Shimmer as="span" duration={1} className="font-medium">
                Thinking…
              </Shimmer>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {status === "error" && /credit|limit|402/i.test(String(error.message))
                ? "AI credits are used up for this workspace — add credits to keep chatting."
                : /sign in|401|unauthori/i.test(String(error.message))
                ? "Your sign-in has ended. Sign in again to keep chatting."
                : "Couldn't get an answer just now. Try again in a moment."}
            </p>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {signedOut ? (
        <div className="mb-4 overflow-hidden rounded-3xl border border-border bg-card shadow-card">
          <SignInPrompt heading="Sign in to chat with the Tripful assistant" />
        </div>
      ) : (
      <PromptInput
        className={cn("mb-4 rounded-3xl border border-border bg-card p-2 shadow-card")}
        onSubmit={(message) => send(message.text)}
      >
        <PromptInputTextarea
          ref={textarea}
          autoFocus
          value={text}
          placeholder={tripSummary ? "Ask about your trip or how to improve it…" : "Ask about Tripful…"}
          onChange={(e) => setText(e.target.value)}
        />
        <PromptInputFooter className="justify-end">
          <PromptInputSubmit status={status} onStop={stop} disabled={!user || (status === "ready" && !text.trim())} />
        </PromptInputFooter>
      </PromptInput>
      )}
    </div>
  );
}

export function AssistantBar({ threadId, onNew }: { threadId?: string; onNew?: () => void }) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-3">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="rounded-full px-2"
          onClick={() => navigate(threadId ? { to: "/assistant/$threadId", params: { threadId } } : { to: "/assistant" })}
        >
          <ArrowLeft className="size-4" />Chats
        </Button>
        <img src={assistantMark} alt="" width={816} height={816} loading="lazy" className="size-6" />
        <span className="font-display text-lg font-extrabold">Tripful assistant</span>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="rounded-full"
        onClick={() => {
          const thread = createThread();
          (onNew ?? (() => navigate({ to: "/assistant/$threadId", params: { threadId: thread.id } })))();
        }}
      >
        <MessageSquarePlus className="size-4" />New chat
      </Button>
    </div>
  );
}
