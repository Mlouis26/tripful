# Money reminders on the Payments tab

## What changes for people

### 1. "Needs a nudge" list (organizer only, top of Payments)
- Lists members who still owe money and whose next unmet payment date has passed or falls within 7 days. Overdue first (longest overdue at the top), then soonest due.
- Never lists the organizer or guests covered by the group.
- Each row: name, balance, and "Overdue N days", "Due today" or "Due in N days".
- Hidden when nobody qualifies.

### 2. Copy and Text on each row
- Copy puts the personal message on the clipboard.
- Text appears only when a number is saved for that guest. It opens the phone's own messages app with the message filled in. Nothing is sent by Tripful.
- Numbers load only for the signed-in organizer, exactly as on the guest list today. An organizer who is not signed in on that device sees Copy only.

### 3. Personal message
```text
Hi Sam, a reminder for our Austin trip: $95.00 is due Jan 10.
Pay via Venmo @moise · Cash App $moise · Zelle moise@example.com
Trip details: https://tripful.lovable.app/group/...
Amounts may change if plans change.
```
First name only; the "Pay via" line lists only the details the organizer saved and is left out when there are none.

### 4. Group reminder
- Default is generic, no names or amounts:
  "Friendly reminder: payments for our Austin trip are due soon. See your share and how to pay here: {trip link}"
- An "Include names and amounts" switch next to the button produces today's message unchanged (plus the trip link). The switch is off each time the page opens.

### 5. Final plan "Your share" card
- "Next payment due {date}" with the amount, while the viewer still owes something.
- Pay with Venmo, Pay with Cash App (next due amount filled in) and Copy Zelle email, each shown only when the organizer saved that detail.
- Only the viewer's own amounts, as today.

### 6. "I've sent it" (guests only)
- On the share card, a guest with a balance can say they sent a payment: amount (prefilled with the next due amount), how they sent it, and an optional note of up to 140 characters.
- One waiting note per guest at a time. The card then shows "Waiting for the organizer to confirm $95.00", with a Cancel option.
- The organizer sees waiting notes at the top of Payments with Confirm and Not received.
- Confirm records a payment through the existing recording rule; only then does the balance change. Not received closes the note and changes nothing.
- Never offered to the organizer, and refused on the server for the organizer and for covered guests who owe nothing.

### 7. Privacy
- No card or bank fields anywhere. The note field is short free text with a line "Don't include card or bank details."
- Guests never receive anyone's phone number, and receive only their own notes.

## Technical details

### Database (one migration)
- New table `payment_notes`: group, member, amount, method (same five values as payments), note (max 140), status (pending / confirmed / declined / cancelled), created and resolved times. Deleted with the group or the member.
- A unique rule allowing only one pending note per member.
- Reachable only through server code, like `payments` and `booking_items` (row-level security on, no policies, no anon or authenticated access).
- Function `resolve_payment_note` (server-only, execute revoked from public, anon and authenticated): locks the note, requires it to be pending, and on confirm inserts the `payments` row and marks the note confirmed in one step, so a double tap cannot record twice. It refuses a note belonging to the organizer.
- No changes to existing tables.

### Limit on "I've sent it"
The backend has no standard rate-limiting feature, so this would be a simple project-specific limit like the ones already used for guest adds and link lookups: one waiting note at a time, and at most 5 notes per guest per 24 hours, counted from `payment_notes` itself (no extra table). Approving the plan confirms you are fine with that approach.

### Files
- `src/lib/payments.ts`: `nudgeList()` (selection, ordering, day counts, takes "today" as an argument), `personalReminder()`, `groupReminder()` (generic, or the current style when names are included), `firstName()`. `paymentReminder` stays for the detailed style.
- `src/lib/payment-notes.ts` (new): note type, input schema (allowlist: amount, method, note), `canSendNote()`, `canResolveNote()`, `paymentFromNote()`.
- `src/lib/payment-notes.server.ts`, `src/lib/payment-notes.functions.ts` (new): send, cancel, confirm, decline, using the existing group pass checks (`verifyGroup`, organizer flag for confirm and decline).
- `src/lib/group.ts`, `src/lib/group.functions.ts`: `GroupView.paymentNotes` (organizer: all pending; guest: own only).
- `src/lib/guests.ts`, `src/lib/guests.functions.ts`: the organizer's guest list also returns which joined member each guest is, so a number can be matched to a row. Reuses the existing `smsLink()`.
- `src/lib/final-plan.ts`: `viewerShare` also returns the next due amount and date.
- `src/components/PaymentsPanel.tsx`: nudge list, waiting notes, reminder switch. It needs the trip link passed in from `src/routes/group.$id.tsx`.
- `src/components/FinalPlan.tsx`: next payment line, pay buttons, "I've sent it" form.
- Tests: `src/lib/payments.test.ts` (overdue and due-soon selection and order, hidden organizer and covered guests, both templates, sms link encoding), `src/lib/payment-notes.test.ts` (who may send, who may confirm, confirm producing the recorded payment, stripped extra fields), `src/lib/final-plan.test.ts` (next due on the card).
- Memory and `src/lib/AGENTS.md`: the new rules, including that saved numbers are now also used for the organizer's own payment reminder texts.

### Checks after building
All tests and typecheck; then a temporary group in the running app at phone width: nudge order, Copy and Text, generic and detailed reminder, share card buttons, guest sends a note, organizer confirms and the balance drops, Not received leaves it unchanged, a second guest sees neither the note nor any number, the organizer cannot send a note. Temporary rows removed afterwards.

## Unsure about
1. "Amount due now" uses the next unmet payment step only. If two dates have both passed, the message asks for the first one, not both added together.
2. People typed on the guest list who have not joined yet have no balance today, so they cannot appear in the nudge list.
3. A balance with no payment date is not listed (there is nothing to be overdue against).
4. The share card exists only once results are locked, so "I've sent it" and the new pay buttons are not available before then. The Payments tab keeps its existing pay buttons for guests at any time.
5. The guest picks how they sent it (needed for the payment record); you asked only for amount and note. Alternative: the organizer picks it on Confirm.
6. Guests can cancel their own waiting note; say if you would rather they could not.
7. The 5-per-day limit number is my choice.
8. Saved guest numbers were promised as "used to text invites from your own phone." The line under the phone field would become "Only you can see numbers. They're used to text invites and payment reminders from your own phone."
