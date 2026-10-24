// Remembers who you are in each group on this device (no accounts). Kept in localStorage so a guest stays joined.
export type GroupCreds = { groupId: string; memberId: string; token: string };
const key = (id: string) => `tripful.group.${id}`;

export function loadCreds(groupId: string): GroupCreds | null {
  if (typeof window === "undefined") return null;
  try {
    const c = JSON.parse(window.localStorage.getItem(key(groupId)) ?? "null") as GroupCreds | null;
    return c?.memberId && c?.token ? c : null;
  } catch {
    return null;
  }
}
export function saveCreds(c: GroupCreds) {
  try {
    window.localStorage.setItem(key(c.groupId), JSON.stringify(c));
  } catch {
    // private mode: you'll be asked for your name again next visit
  }
}
export function clearCreds(groupId: string) {
  try {
    window.localStorage.removeItem(key(groupId));
  } catch {
    // nothing stored
  }
}
