# Roadmap

## Next
- [ ] Phone sign-in, six-digit verification, CAPTCHA and 60-second resend
- [ ] Account settings for verified email/phone linking and shared saved trips
- [ ] SMS provider and Turnstile Auth configuration (needs user credentials/settings)
- [ ] Approximate rolling limit of 3 SMS code requests per phone per hour (approved)

## Done (persistent trips)
- [x] Private trip storage, hashed guest tokens and account ownership
- [x] One-second serialized autosave, Saved/Saving/Retry indicators and complete form/planner restoration
- [x] Email magic links, Google sign-in, automatic user profiles and guest-trip claiming
- [x] My trips: continue, rename, duplicate, delete, status and display-name editing
- [x] Live guest/account saves, generated stay/flight selections, itinerary order, share/reopen, sign-out, second-account isolation and mobile checks; 56 tests passed
- [x] Email request error state checked; real inbox delivery and external Google sign-in remain unverified (test email uses a reserved domain)

## Done (two-step trip planning)
- [x] Two-step form with preserved choices, budget slider, interests, pace, vibe, summary and skip defaults
- [x] Pass personalization into all suggestion generation and show tailored Why this pick explanations
- [x] Verify back navigation, mobile layout, flight validation, live default and personalized generation; 50 tests passed

## Done (home flight inputs)
- [x] Hide dates until a city is entered; default to trip dates and sync only unedited fields
- [x] Gentle return-before-departure warning; preserve multiple cities and traveler counts
- [x] Add regression tests for visibility, defaults, manual edits, and date order

## Done (activities upgrade)
- [x] View details links (Maps / Google / Tripadvisor, verified official sites first + More reviews), link icons, Estimate label, Booking required tag
- [x] Add your own activity (all guests), Suggested by the group section, auto-add to vote with organizer toggle, edit/delete own (organizer any), costs flow once planned/locked
- [x] Special requests box → 3-4 AI matches

## Done (payments & permissions)
- [x] Payments tab: per-person owed/paid/balance/status, flight split even vs own, record method + note
- [x] Deposit milestones with per-person due dates, progress bar, Send reminder, Venmo/Cash App/Zelle link-outs
- [x] Cost-change flag; organizer-only edits/locks/payments, guests see only their own balance

## Done (group polls)
- [x] Invite group link, join with a name, organizer = creator
- [x] Add to vote on stays, flights, activities; Yes/Maybe/No with live counts, voter names or anonymous
- [x] Top picks ranking + Lock in (locked stays/activities flow into totals and itinerary)
- [x] Per-poll deadline with "Closes in X days"; guest list with pending voters and Copy reminder message

## Done
- [x] Lodging type (rental / hotel / both) with side-by-side sections and rental-vs-hotel total comparison
- [x] Interest chips + custom interests, activities grouped by interest with duration, Regenerate and More like this
- [x] Drag-and-drop day itinerary (morning/afternoon/evening), tap fallback, 4h overload warning, survives refresh, feeds totals, read-only share link
- [x] AI assistant that answers questions about the app and helps plan — separate chats at /assistant/<id>, nothing kept after the page closes, trip-aware answers verified against live totals
- [x] Pick new app name — Tripful
- [x] Rename app across copy, SEO/meta, AI prompt, share titles
- [x] Add trip-type selection to the form (bachelor party, group trip, couples trip)
- [x] Keep free-share toggle — label varies by trip type ("Groom"/"One person"/"One couple goes free"); `groomFree` storage key kept for shared-trip snapshots
- [x] Feed trip type into AI prompt (couples trips get one bed per couple + couple-friendly activities)
- [x] Tests updated and passing (7), typecheck clean, couples-trip flow verified end to end in preview
- [x] Widen the first trip type to "Bachelor / Bachelorette" — header reads "bachelor/bachelorette trip", AI prompt plans "a bachelor or bachelorette party", free-share toggle reads "Guest of honor goes free"
