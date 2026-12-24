<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Trip suggestions come from a server function (src/lib/trip.functions.ts → ai.server.ts) using Lovable AI structured output; keeps the AI key server-side.
- Shared trips use immutable JSON snapshots marked `is_shared` in `trips`; server UUID reads return only shared rows, keeping private autosaves off public share links.
- Private trip persistence stores the complete form and planner snapshot alongside searchable fields; debounced writes are serialized to preserve selections and itinerary order. Account functions use authenticated RLS; guest functions verify a hashed browser token on unowned rows. Claiming clears that token before account access.
- Auth has one root listener for validated identity transitions and guest-trip claiming; profiles auto-create at signup, and sign-out clears protected query caches and the active trip pointer.
- Cost math lives in src/lib/trip.ts `calcTotals` with tests in trip.test.ts; UI never duplicates the formula.
- Home flight-date visibility, fallback dates, and date-order validation use `flightFormDates` in src/lib/trip.ts so the form and regression tests share the same rules.
- Home planning uses two steps with choices held in the parent form; `surpriseTripInput` supplies skip defaults without destroying edits, and `personalizationContext` feeds all AI suggestion paths so preferences and explanations stay consistent. New snapshot fields remain optional for older shared trips.
- Trip type ("bachelor" | "group" | "couples") lives on `TripInput.tripType`. Old shared-trip snapshots predate it and must keep loading: `tripTypeLabel` falls back to "group trip". Keep the `groomFree` field name for snapshot compatibility; only its UI label varies by trip type.
- Assistant chat streams from a TanStack server route (src/routes/api/chat.ts → src/lib/chat.server.ts) rather than a server function, because the AI SDK UI stream needs a raw SSE endpoint and the AI key must stay server-side.
- Assistant conversations are ephemeral by design: messages live only in memory, thread ids live in the URL, thread titles in sessionStorage (src/lib/assistant/threads.ts); the in-progress trip is mirrored to sessionStorage (src/lib/trip-store.ts) and passed to the model as text from `describeTrip()` so nothing new is invented.
- Itinerary lives on `TripState.itinerary` (activity ids per "day:slot"); budgeted activities = `plannedActivityIds()` (legacy ticks ∪ itinerary) so old snapshots still total correctly. Drag-and-drop uses dnd-kit in src/components/Itinerary.tsx with a tap menu fallback.
- Stays are never AI-generated: `suggestions.stays` holds only listings a person added (`source: "user"`); always read them through `userStays()` so legacy AI stays in old snapshots stay hidden and uncounted. Search links come from `staySearchLinks()` (filtered by `TripInput.lodging`), cost from `stayCost()`; `selectedStayId` is the counted one and `stayPicks` is legacy-only.
- Group voting (/group/$id) has no accounts: each guest gets a random token kept in localStorage (src/lib/group-store.ts) with only its hash stored; the group tables are service-role only and every read/write goes through src/lib/group.functions.ts, so anonymous polls never leak voter names. Counts refresh by polling, not Realtime, for the same reason. Locked picks are applied with `applyLocks()` (src/lib/group.ts).
- Payments (Payments tab on /group/$id) only track money; nothing is charged. Shares come from `memberShares()` in src/lib/payments.ts (calculator per-person + flight split), settings live in `trip_groups.payment_settings`, records in `payments`. Same service-role-only + token model as voting: organizer-only writes are checked in group.functions.ts, and guests receive only their own payment rows. Each payment stores the share at record time so changed costs can be flagged.
- In a group, only the organizer's plan edits persist (`updateGroupTrip`); guests get `TripPlanner readOnly`.
- Activity card rules live in src/lib/activities.ts: `bookingLink()` gives "Book on provider site" only for a link a person added or one `verifySites` (ai.server.ts) loaded and matched to the AI's `provider`; anything else is a web search. AI `name` is a generic activity, never a business. Owner-added activities are `source: "user"` in the snapshot (`groupTotal` split by `activityCostPerPerson()`); a thumbs-up is a Yes vote via `likeActivity`. Why: no invented links or business names.
- Guest-submitted activities live in `group_activities` (service-role only, via group.functions.ts; author or organizer may edit). They are merged into the trip as `source: "group"` activities with id `u:<uuid>` (`withGroupActivities`) and stripped before the trip snapshot saves (`withoutGroupActivities`), so itinerary, locks and calcTotals treat them like any activity. Auto-adding to the vote is `trip_groups.auto_vote_activities`.
- Set plans (already-decided events) live on `TripInput.setPlans` so every AI path, autosave, share and group view carries them; read them only through `splitSetPlans()` / `setPlanSlots()` / `setPlansContext()` in src/lib/trip.ts (blocked slots, costs and prompts share one rule). `draftSchema` strips unknown keys, so new draft fields must be added there.
- dnd-kit mounts only when `useTapOnly()` is false; onboarding state lives in src/lib/onboarding.ts.
- One group per saved trip: `ensureTripGroup` (guests.functions.ts → guests.server.ts) is the only creator, keyed by unique `trip_groups.source_trip_id`; a pre-plan group has `plan_ready = false` and the built plan goes into the same row. Guest list details: src/lib/AGENTS.md.
- Lock-results review uses `src/lib/group-results.ts` for defaults, validation and the projected plan; `finalize_group_results`/`reopen_group_results` perform the locked, reversible group/trip updates, and vote RPCs reject finalized polls. Why: preview, persistence and late-vote enforcement must share one revision.
