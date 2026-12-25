# Booking checklist on the group page

## What people will see

A new **Booking** tab on the group page, shown only while results are locked (trip status "finalized"). It disappears again if voting is reopened.

**Summary at the top**
- Progress bar with "3 of 6 booked".
- Estimated per-person total, current per-person total, and the difference (for example "+$40 per person").
- When the current total is higher than the estimate, the existing "Costs changed" notice on the Payments tab is raised, with the amount.

**Rows**
- One row per locked stay and per locked activity.
- One read-only row per flight already entered in Flights, showing the departure city, its existing label ("Booked" or "Selected, not booked yet") and its entered price, or "No price entered". Flights are still edited only in the Flights section.
- Each stay or activity row has:
  - Status: Not booked / Booked.
  - Booked by: the organizer or any member who has joined. Defaults to the organizer.
  - Optional "Book by" date.
  - When Booked: "Real price per person". If left blank, the estimate stays and the row shows "Add the price."
- People who cannot edit a row see it as plain text, for example "Booked by Sam" or "Sam is booking this by Mar 3".
- Under the list: "Tripful never stores confirmation codes, passenger names or ID." There is no notes or free-text field anywhere on a row.

**Phone layout**
- Rows are stacked cards with full-width controls and 44px tap targets; on wider screens the fields sit in one line.

## Rules

- **Who can change a row:** the organizer and the member assigned in "Booked by". Only the organizer can change who is assigned. Everyone else is read-only. The server checks this on every save, not just the screen.
- **Only while locked:** saves are rejected unless results are locked and the row's pick is one of the locked picks.
- **Price swap:** a row that is Booked with a price replaces that item's estimate in the trip total and the per-person split. Booked without a price, or Not booked, keeps the estimate.
- **Reopened voting:** nothing is deleted. A saved row whose pick is no longer locked is shown as "Needs review", does not count toward totals or progress, and cannot be edited until that pick is locked again. If the same pick is locked again, the row comes back as it was.
- **Progress count:** stays, activities and entered flights all count; a flight counts as booked when its Flights status is "Booked".
- **Confirmation numbers:** no field exists for them, and the server keeps only the known fields (status, booked by, book-by date, price), dropping anything else that arrives.

## Technical details

### Database change (one migration)

New table `booking_items`, reachable only through server code like the other group tables (row-level security on, no policies for visitors):

- `group_id` (to `trip_groups`, removed with the group)
- `kind` ('stay' or 'activity') and `ref_id`, unique per group
- `status` ('not_booked' or 'booked')
- `booked_by_member_id` (to `group_members`; empty means the organizer)
- `book_by` (date, optional)
- `price_per_person` (number, optional, zero or more)
- `updated_at`

No existing table or column changes. "Needs review" is worked out when the page loads (a saved row whose pick is not locked), so the lock and reopen database functions stay untouched. Rows are saved on first edit; a locked pick with no saved row shows as Not booked, assigned to the organizer.

### Files expected to change

New:
- `src/lib/bookings.ts` — the only rule for the checklist: build rows from locked picks, saved rows and `flightRows()`; `applyBookings(trip, rows)` returns the trip with real prices swapped in so `calcTotals` and `memberShares` are reused unchanged; `bookingSummary()` (progress, estimate, current, difference, over-estimate flag); `canEditBooking()`; the save schema that drops unknown fields.
- `src/lib/bookings.test.ts` — tests listed below.
- `src/lib/bookings.server.ts` and `src/lib/bookings.functions.ts` — `saveBooking`: verifies the member pass with `verifyGroup`, requires finalized status and a locked pick, applies `canEditBooking`, validates the assignee belongs to the group, then saves.
- `src/components/BookingChecklist.tsx` — the tab content.

Changed:
- `src/lib/group.ts` — `GroupView.bookings`.
- `src/lib/group.functions.ts` — `getGroup` also returns the saved booking rows to joined members.
- `src/routes/group.$id.tsx` — the Booking tab; when finalized, the read-only plan and the Payments tab receive the trip with real prices applied.
- `src/components/PaymentsPanel.tsx` — the existing "Costs changed" notice also shows when booked prices push the per-person total above the estimate (today it only appears for people with a recorded payment).
- `src/lib/AGENTS.md` and project memory — one rule each for the checklist.
- The generated database types file updates itself with the migration.

Not changed: voting, lock/reopen logic, Flights, the guest list, the planning form, the assistant, My trips.

### Tests

- Price swap: booked stay and booked activity with a price replace the estimate; booked without a price keeps the estimate and reports "Add the price"; not-booked rows change nothing.
- Totals: progress count (including flights), estimated vs current per-person total and the difference, with a covered guest in the split.
- Permissions: organizer can edit any row; assigned member can edit their own row but not reassign it; other members cannot edit; nothing can be edited when results are not locked.
- Cost-change flag: raised when the real total is higher than the estimate, not raised when equal or lower; a member with a recorded payment is flagged through the existing `costChanged`.
- Needs review: a saved row whose pick is unlocked is kept, marked, and left out of totals.
- A save carrying a confirmation number keeps only the known fields.
- All existing tests keep passing; typecheck; browser check at phone width as organizer, assigned member and another guest.

## Things I am unsure about

1. **Stay price "per person".** Stays are estimated as one total today. I plan to multiply the entered per-person price by the full headcount (the same rule activities use), so covered guests still count toward the cost while paying nothing. The alternative is a "total price" entry for stays.
2. **Who can reassign "Booked by".** Planned as organizer only; the assigned member can change status, date and price.
3. **Flights in the progress count.** Planned to count entered flights ("3 of 6 booked" includes them). They could instead be listed without counting.
4. **Per-person totals shown.** Planned to use the same per-person trip total as the plan page, which leaves flights out (they stay in Payments shares as today).
5. **Cost-change flag when the total goes down.** The existing flag already fires for any change on someone with a recorded payment; the new trigger fires only when the total is higher, as asked.
6. **"Needs review" rows.** Planned to keep them visible with no remove button. An organizer-only "Remove" could be added if wanted.
7. **My trips.** The saved trip in My trips would keep showing estimated totals; real prices apply on the group page only. Carrying them over is possible but touches the trip-saving code.
