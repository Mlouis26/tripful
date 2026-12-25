# Roadmap

## Booking checklist
- [x] Private booking storage and permission-checked saves.
- [x] Checklist, price projection and cost-change notice.
- [x] Phone/member browser checks and final typecheck; 223 tests passing.

## Next
- [ ] Enable phone sign-in with an SMS provider in More → Users → Settings → Phone (user provider credentials)
- [ ] Supply the public Turnstile site key, then enable Turnstile with its secret key in More → Users → Settings → Advanced → CAPTCHA; publish before live testing

## Done (flight info and listing link reader)
- [x] Flights: "Already booked" / "Still looking" per departure city, outbound and return form, "Booked" and "Selected, not booked yet" cards, entered price replaces the estimate in the flight total and split, outside-dates warning, kept by "Skip, surprise me"
- [x] Add a listing: reads Airbnb, Vrbo and Booking.com links safely and fills empty fields; date-mismatch warning; per-visitor limit
- [x] Live results on 2026-12-21: Airbnb gave name, bedrooms, beds; Vrbo gave name only; Booking.com blocked the lookup; no site gave a price. Not checked live: group Payments tab and the group page

## Done (set plans)
- [x] "Already have plans?" on step 2: add, edit, remove set plans (what, day, starts/ends, optional place and cost per person); kept by "Skip, surprise me"
- [x] Itinerary: "SET PLAN · LOCKED" cards with "Edit plan"; covered slots are blocked for drag, the Add to itinerary menu, the Move menu and auto-placed locked picks
- [x] Set plans passed to initial suggestions, regenerate, more-like-this, special requests and the assistant; cost per person in total and split
- [x] Saved, restored, shared and shown read-only; end-before-start error with an "Ends after midnight" switch; plans outside changed trip dates are flagged, not dropped
- [x] 91 tests; live check of form, surprise-me, blocked menu and drag, edit, refresh and shared read-only view. Not checked live: the date-change warning, the group page, the assistant

## Done (stays without invented properties)
- [x] AI no longer generates stays; older AI-suggested stays are hidden and not counted
- [x] Find stays card: Airbnb, Vrbo and Booking.com external searches prefilled with destination, dates, guests and editable max nightly price
- [x] Add a listing (link, name, nightly or total price, bedrooms, beds); listing cards, group vote (auto-added for organizers), chosen listing feeds total and per-person split; estimate note
- [x] 77 tests; live add/select/reload check. Not checked live: group voting on a listing, and whether Vrbo/Booking.com honour the price filter

## Done (phone sign-in and account linking)
- [x] Email/Phone choice on sign-in and Save your trip, Google preserved, country-aware formatting and validation
- [x] Six-digit SMS verification, clear wrong/expired errors, fresh CAPTCHA per send and 60-second resend timer
- [x] Approximate rolling limit of 3 code requests per phone per hour for sign-in and account linking; hashed server-only request records with RLS and no public policies
- [x] Account settings for verified email/phone linking, existing guest-trip claiming reused for phone sign-in, trip RLS unchanged
- [x] 71 regression tests; live desktop/mobile sign-in, Save your trip and signed-in Account settings checks; no real SMS sent because provider/CAPTCHA credentials are not configured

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
