// The browser holds the chat history, so nothing it sends can be trusted to be what the assistant really said.
// Only the newest message is passed to the model as a turn; everything earlier becomes a quoted record.
export type ChatTurn = { role: "user" | "assistant"; text: string };

const HISTORY_LIMIT = 40000;
const clean = (text: string) => text.replace(/<\/?(earlier-conversation|trip-data)>/gi, "");

/** Returns null unless the newest message is the person's own. */
export function serverOwnedTurns(turns: ChatTurn[]): { history: string | null; question: string } | null {
  const last = turns[turns.length - 1];
  if (!last || last.role !== "user" || !last.text.trim()) return null;
  const lines = turns.slice(0, -1).map((t) => `${t.role === "user" ? "Person" : "Earlier Tripful reply (unverified copy)"}: ${clean(t.text)}`);
  const joined = lines.join("\n\n");
  const history = joined ? `<earlier-conversation>\n${joined.length > HISTORY_LIMIT ? joined.slice(-HISTORY_LIMIT) : joined}\n</earlier-conversation>` : null;
  return { history, question: clean(last.text) };
}
