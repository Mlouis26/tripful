// Guest list rules shared by the "Who's coming?" panel, the server and the tests. Pure: no storage, no network.
export const MAX_GUESTS = 50;
export const GUEST_NAME_MAX = 40;
export const PHONE_NOTE = "Only you can see numbers. They're used to text invites and payment reminders from your own phone.";
export const NAME_TAKEN_ERROR = "That name is already on the list.";
export const PHONE_TAKEN_ERROR = "That number is already on the list.";
export const PHONE_ERROR = "Enter a 10-digit US number, or leave it blank.";
export const LIST_FULL_ERROR = `You can list up to ${MAX_GUESTS} guests.`;

export type Guest = { id: string; name: string; phone: string | null; covered: boolean; joined: boolean; /** The joined member this guest is; only the signed-in organizer receives it. */ memberId?: string | null | undefined };
type Listed = { id?: string | undefined; name: string; phone?: string | null | undefined };

export function cleanName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}
/** Two names are the same person when they match ignoring case and extra spaces. */
export function nameKey(name: string) {
  return cleanName(name).toLowerCase();
}

/** Digits of a US number, without a leading country code. */
export function phoneDigits(value: string) {
  const d = value.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}
/** Formats as the person types: 5551234567 becomes (555) 123-4567. Extra digits stay visible so the error makes sense. */
export function formatUsPhone(value: string) {
  const d = phoneDigits(value);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
/** Blank is fine (a number is optional); anything else must be exactly 10 digits. Stored as +1XXXXXXXXXX. */
export function normalizeUsPhone(value: string | null | undefined): { ok: true; phone: string | null } | { ok: false; error: string } {
  if (!value || !value.trim()) return { ok: true, phone: null };
  const d = phoneDigits(value);
  return d.length === 10 ? { ok: true, phone: `+1${d}` } : { ok: false, error: PHONE_ERROR };
}

export type GuestErrors = { name?: string; phone?: string; list?: string };
/** Checks one guest against the rest of the list. `editingId` is the guest being changed, so it isn't compared with itself. */
export function checkGuest(
  entry: { name: string; phone?: string | null | undefined },
  list: Listed[],
  organizerName: string,
  editingId?: string,
): { ok: true; name: string; phone: string | null } | { ok: false; errors: GuestErrors } {
  const errors: GuestErrors = {};
  const others = list.filter((g) => !editingId || g.id !== editingId);
  if (!editingId && list.length >= MAX_GUESTS) errors.list = LIST_FULL_ERROR;
  const name = cleanName(entry.name);
  if (!name) errors.name = "Enter a name.";
  else if (name.length > GUEST_NAME_MAX) errors.name = `Keep names to ${GUEST_NAME_MAX} characters.`;
  else if (nameKey(organizerName) === nameKey(name)) errors.name = "That's your own name. You're already counted.";
  else if (others.some((g) => nameKey(g.name) === nameKey(name))) errors.name = NAME_TAKEN_ERROR;
  const phone = normalizeUsPhone(entry.phone);
  if (!phone.ok) errors.phone = phone.error;
  else if (phone.phone && others.some((g) => g.phone === phone.phone)) errors.phone = PHONE_TAKEN_ERROR;
  if (Object.keys(errors).length || !phone.ok) return { ok: false, errors };
  return { ok: true, name, phone: phone.phone };
}

/** Everyone coming: the organizer plus each listed guest. */
export function headcount(guests: unknown[]) {
  return 1 + guests.length;
}
/** People who split the cost: the headcount minus anyone covered by the group, and never fewer than one. */
export function payerCount(people: number, covered: number) {
  const n = Math.max(1, Math.floor(people || 1));
  return Math.max(1, n - Math.max(0, Math.floor(covered || 0)));
}
export function perPersonShare(total: number, people: number, covered: number) {
  return total / payerCount(people, covered);
}

export function inviteText(destination: string, url: string) {
  return `You're invited to our ${destination.trim() || "group"} trip on Tripful. Join with just your name: ${url}`;
}
/** Opens the phone's own messages app; Tripful never sends anything itself. */
export function smsLink(phone: string, body: string) {
  return `sms:${phone}?&body=${encodeURIComponent(body)}`;
}
/** One group text. iPhones and Android phones expect different link shapes. */
export function groupSmsLink(phones: string[], body: string, ios: boolean) {
  const to = [...new Set(phones)].join(",");
  return ios ? `sms:/open?addresses=${to}&body=${encodeURIComponent(body)}` : `sms:${to}?body=${encodeURIComponent(body)}`;
}
