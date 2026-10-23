// Assistant threads live in this browser tab only (sessionStorage): the thread list
// survives navigation and reloads in the same tab, and is gone when the tab closes.

export type ThreadMeta = { id: string; title: string; updatedAt: number };

const KEY = "tripful.assistant.threads.v1";

function read(): ThreadMeta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const rows: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(rows)
      ? rows.filter((r): r is ThreadMeta => !!r && typeof (r as ThreadMeta).id === "string")
      : [];
  } catch {
    return [];
  }
}

function write(threads: ThreadMeta[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(threads));
  } catch {
    // storage full or blocked: the chat still works, the list just won't persist
  }
}

export function listThreads(): ThreadMeta[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `t${Date.now()}${Math.floor(Math.random() * 1e6)}`;
}

export function createThread(title = "New chat", id = newId()): ThreadMeta {
  const thread: ThreadMeta = { id, title, updatedAt: Date.now() };
  write([thread, ...read().filter((t) => t.id !== id)]);
  return thread;
}

/** Makes sure a thread opened by URL exists, so a pasted or reloaded link still works. */
export function ensureThread(id: string): ThreadMeta {
  const existing = read().find((t) => t.id === id);
  if (existing) return existing;
  return createThread("New chat", id);
}

export function touchThread(id: string, title?: string) {
  const rows = read();
  const next = rows.map((t) => (t.id === id ? { ...t, updatedAt: Date.now(), title: title ?? t.title } : t));
  write(next.some((t) => t.id === id) ? next : [{ id, title: title ?? "New chat", updatedAt: Date.now() }, ...next]);
}

export function deleteThread(id: string) {
  write(read().filter((t) => t.id !== id));
}
