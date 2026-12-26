# Final plan tab on the group page

## What people will see

When results are locked, the group page gets a new first tab, **Final plan**. It opens by default for everyone on a finalized trip, including a guest who has just joined from the trip link. Before results are locked the tab does not exist and the page opens on Vote as it does today. If the organizer reopens voting while someone is on the tab, they move back to Vote.

The tab is one read-only column, top to bottom:

1. **Header**: destination, dates, number of people, and a "Finalized" badge. "Last updated" sits here when a date is known.
2. **Your flight**: the flight saved for the viewer's own departure city: date, airline, departure and arrival times for the outbound and return legs, and its status (Booked, or Selected, not booked yet). If the viewer has no departure city, or no flight is saved for it, the line reads "No flight entered for your city." No other city's flight appears in this section.
3. **Stay**: name, bedrooms and beds, who booked it (from the booking checklist: "Booked by Sam", or "Not booked yet"), and a "View listing" link when the listing has one.
4. **Day by day**: the existing itinerary, read-only, with no drag and drop and no move or remove menus. Each activity carries a **Booked** or **Not booked yet** badge from the booking checklist. Times appear only on set plans, which already have a start and end; other activities keep their Morning, Afternoon or Evening slot.
5. **Your share**: the viewer's per-person cost labeled "before flights", what they have paid, and what is left. Only the viewer's own numbers, also for the organizer.
6. **Actions**, as large full-width buttons on phones:
   - **Add to calendar** downloads a calendar file made in the browser. Nothing is saved or sent anywhere.
   - **Save as PDF** opens the print view, with navigation, tabs and buttons hidden and one clean column.
   - **Copy link** copies the trip link.

## Calendar file contents

- Stay check-in and check-out, each as an all-day event on its date, named after the stay.
- Each itinerary activity on its day. Set plans become timed events using their start and end as entered. Other activities become all-day events with the slot in the title ("Morning: Kayak tour"), because no clock time exists for them and none will be invented.
- The viewer's own flight only: one event per leg, using the departure and arrival dates and times as entered.
- All times are written as plain local times with no timezone and no conversion.
- Only these fields are ever written: names, dates, times, airline, flight number, place of a set plan, and the stay's listing link. No confirmation codes, passenger names, ID, phone numbers, guest names or prices.

## Technical details

### Files expected to change

New:
- `src/lib/final-plan.ts`: pure helpers shared by the tab and the calendar file.
  - `viewerFlight(input, origin)`: the saved flight for exactly that city, or none. Uses `flightForCity`.
  - `finalStay(trip, rows, members)`: the selected user-added stay plus its booking row and booker's name.
  - `bookedBadges(rows)`: map of stay/activity id to Booked or Not booked yet (rows marked Needs review are ignored).
  - `viewerShare(trip, me, payments)`: before-flights share (0 when covered or free), paid, left.
  - `lastUpdated(bookings)`: newest booking change, or none.
- `src/lib/ics.ts`: `buildTripCalendar({ trip, stay, flight, now })` returning the file text. Escapes backslash, semicolon, comma and newlines; folds lines at 75 bytes without splitting a multi-byte character; CRLF line ends; floating `DTSTART:YYYYMMDDTHHMMSS`; all-day `VALUE=DATE` with the end date one day later; stable ids per event. Builds each event from a fixed list of fields, so anything extra on the input cannot reach the file.
- `src/lib/final-plan.test.ts` and `src/lib/ics.test.ts`: tests listed below.
- `src/components/FinalPlan.tsx`: the tab body and the three actions.

Changed:
- `src/routes/group.$id.tsx`: add the tab as the first trigger when finalized, and make the tab selection controlled so the default follows the finalized status. Nothing else on the page moves.
- `src/components/Itinerary.tsx`: one optional prop on `ItineraryBoard` to show a badge per activity; unused everywhere else, so other screens look the same.
- `src/lib/group.ts` and `src/lib/group.functions.ts`: return the booking rows' existing change date so "Last updated" can be shown.
- `src/styles.css`: a small print block (hide the account header, tab list, buttons and toasts; single column; no shadows).
- `src/lib/AGENTS.md`: one rule for the Final plan helpers. Project memory: a short "Final plan" entry.

### Database changes

None. Everything shown already exists: the group's plan, each member's departure city, booking rows (which already keep a change date), and the viewer's own payment rows.

### Tests

- Calendar file: escaping of commas, semicolons, backslashes and newlines; a long title folds at 75 bytes and unfolds back to the original; multi-byte text is not split; check-in and check-out dates; all-day end date; floating times with no `Z` or `TZID`; an overnight flight uses its arrival date.
- Viewer's flight: with flights saved for two cities, only the viewer's appears in the helper result and in the file; no city or no match gives none.
- Private fields: a trip fixture carrying a confirmation code, passenger name, ID and phone number produces a file containing none of them.
- Badges and share: Booked / Not booked yet per row, Needs review ignored; covered guest's share is $0; paid and left add up.
- All 224 existing tests stay untouched and must pass; typecheck and build; then a check in the running app at phone and desktop widths as an organizer and as a guest from another city, including the print view and the downloaded file.

## Things I am unsure about

1. **"What is left" versus "before flights".** Payments today track each person's full share, flights included. I plan to show: share before flights, a separate "Flights" line only when the group splits flights, paid, and a "left" figure that matches the Payments tab. If you would rather "left" ignore flights, it would disagree with Payments.
2. **Real prices.** The share would use booked prices the organizer has approved, the same as the Payments tab, not the original estimate.
3. **No departure city set.** Only the organizer assigns departure cities today. A guest without one sees "No flight entered for your city." I would not add a way for guests to choose their own city in this change.
4. **Other cities' flights elsewhere.** They stay visible to members in the Trip plan and Booking tabs, as you asked earlier. The rule here covers the Your flight section and the calendar file only.
5. **Activities without a time.** They go into the calendar as all-day events with the slot in the title, instead of guessed hours.
6. **Flight number.** It is shown and written to the calendar when entered. It is not a confirmation code, but say so if you want it left out.
7. **Last updated.** Only booking changes have a date today, so it would show the latest booking change and be hidden when nothing has been booked. Recording the time results were locked would need a small database change, which I have left out.
8. **Copy link.** The trip link is the invite link, so someone new who opens it can still join with a name, as today.
9. **Stay with no booking row or listing link.** It shows "Not booked yet" and no link, rather than a search link.

## Optional ideas

- Save the time results were locked, so "Last updated" always has a value.
- Let guests choose their own departure city.
