# Lock results review

## Scope
Add an organizer-only review on the existing group page. Reuse the existing polls, scoring, reminders, cost calculation, guest permissions and trip status. No new AI access, messaging service or unrelated changes.

## Confirmed current behaviour
- `rankPolls` scores Yes as two points and Maybe as one, breaking points ties by Yes votes.
- Polls have an individual `locked` flag. Both vote paths reject individually locked polls or expired deadlines, but there is no group-wide finalization check.
- `applyLocks` selects a locked stay and adds locked activities to the itinerary. It does not remove unchosen activities already counted, and it does not apply flight locks.
- Group trips and saved trips are separate copies linked by `source_trip_id`. Status is currently on saved `trips` only; the My trips control updates that status without updating the group.
- `calcTotals` supplies the shared per-person estimate and respects covered guests. Flights are separate and included in Payments through the existing flight/share helpers.
- Guests must have a valid current member pass to receive the plan; this remains unchanged.

## 1. Review and defaults
- Show **Lock results** only to the organizer when the plan is ready, at least one poll exists, and results are not finalized.
- Open a phone-friendly review dialog with full-width rows and large tap targets.
- Rank stay options with `rankPolls`, showing Yes, Maybe, No and points for each. Use a single-choice control. If stay polls exist, exactly one valid stay is required; if none exist, preserve the current stay without blocking an activity-only review.
- Preselect the highest-ranked stay unless the first two tie on both points and Yes votes. In that case show a tie notice and require an explicit choice. A zero-vote tie also requires a choice.
- Show activity checkboxes, preselected when Yes votes reach `ceil(group size / 2)`. Group size is the full invited headcount: organizer, covered guests and unclaimed names. An activity may still be picked manually; zero activities is valid.
- Review flight options per departure city, choosing one option for each city that has options. Keep existing flight selections for cities without flight polls. Do not invent flights, fares or flight details.
- Covered people count for voting, even though they do not pay.
- Reuse `pendingVoters` and `reminderMessage` to show incomplete voters and **Copy reminder**. Keep names of unclaimed invitees separate so they are not falsely described as members who voted.

## 2. Matching estimate and final plan
- Add one pure results-selection helper used for the preview and the server action.
- Start from the latest plan with guest activities merged. Remove unchosen poll-backed activities from both legacy selected ids and itinerary slots; retain non-polled activities, extras, entered flights and already-decided set plans.
- Apply the chosen stay, activities and per-departure-city flight selections using the existing lock/placement logic. Never place a chosen activity into a slot blocked by a set plan; flag a placement conflict rather than overwriting an event.
- Calculate the live shared per-person estimate with `calcTotals`; label flights as separate, matching today's calculator. Keep Payments using the existing flight split and `costChanged` flag.
- Validate selected ids and references on the server against the current group, never accept a client-provided final trip or total. If the plan or poll list changed while reviewing, request a refreshed review rather than overwriting newer work.

## 3. One atomic confirmation
- A single server action verifies the organizer's current credentials and submits one transactional operation in Lovable Cloud.
- Lock the group row and validate plan readiness, poll ownership, stay cardinality, flight policy and review revision.
- Record the pre-review selection/placement state and previous per-poll locks so reopening can undo only this review's effects.
- Mark chosen polls locked. Mark every unchosen poll **Not picked** and close voting on every poll without removing votes or options.
- Persist the resulting group plan and linked saved-trip snapshot/searchable selection fields, set status to `finalized`, and save the results marker in the same transaction. Either everything succeeds or nothing changes.
- Serialize vote writes against that same group row so an in-flight vote cannot land after finalization. Cover Yes/Maybe/No and activity thumbs-up (including removing a like).
- Reject new poll creation and changes that would silently bypass finalized results. Preserve existing organizer editing outside finalization, but require reopening before changing result selections or regenerating the finalized plan. Flush pending organizer edits before opening/confirming the review.

## 4. Finalized view and reopening
- Show **Voting closed. This is the final plan.** to guests; disable all voting controls and thumbs-up actions. Label picked polls **Locked** and the others **Not picked** in Vote and Top picks.
- Organizer sees **Reopen voting**, with confirmation. If payments exist, warn that costs may change; retain all payment records and their recorded share amounts.
- Reopening runs atomically, restores the pre-review locks and result selection/placement changes, clears Not picked markers and sets status to `voting`. Preserve unrelated plan data and existing votes. Previously expired deadlines remain closed and can be changed with the existing controls.
- After subsequent cost changes, keep using the existing Payments cost-change warning; do not falsely claim reopening alone changed a share.

## 5. My trips stays synchronized
- Use one status transition path for linked saved/group trips. A linked-trip Finalized selection opens this review rather than silently bypassing picks; selecting Voting or Draft after results were locked requires the same reopening confirmation and payment warning.
- Keep ordinary status changes for trips without a group or without results unchanged. For linked trips with no polls, manual finalization remains possible and closes group voting; reopening does not invent locks.
- Refresh group details, saved-trip details and My trips after every transition. Do not let background autosaves reset the status or overwrite result selections.
- Preserve legacy ownerless groups: organizer member credentials still authorize group actions, while saved-trip synchronization only happens when a valid linked trip exists.

## Database changes
One additive migration:
- `trip_groups.status`: draft/voting/finalized, initialized from its linked saved trip where available, with a sensible voting default for legacy ready groups.
- `trip_groups.results_review`: nullable private metadata storing review provenance and pre-review choices/locks needed for safe undo. No phone numbers or payment copies.
- `poll_items.not_picked`: boolean default false, distinct from the existing chosen `locked` flag.
- Transactional lock/reopen/status operations plus vote-write protection serialized on the group row. Restrict privileged operations to the existing server-only service access; verify organizer permissions before mutation. Preserve existing row-level privacy rules.
No new public tables, no removed columns, and no changes to historical votes or payments.

## Expected files
- New `src/components/LockResultsReview.tsx`: review, estimate, tie/missing-voter notices and reopening confirmation.
- New `src/lib/group-results.ts` and `group-results.test.ts`: defaults, selected-plan projection, validation and undo rules.
- New `src/lib/group-results.functions.ts` and `group-results.server.ts`: authenticated transitions and transactional persistence.
- `src/lib/group.ts` / `group.test.ts`: status/result view fields, closed-vote helpers and regression coverage.
- `src/lib/group.functions.ts`: result metadata reads, vote rejection, per-poll restrictions and coordinated plan edits.
- `src/routes/group.$id.tsx`: review controls, banner, picked/not-picked labels and cache refresh.
- `src/routes/my-trips.tsx` and `src/lib/persistence.functions.ts`: synchronized status transitions and confirmation/review entry.
- `src/lib/guests.server.ts`: preserve status/results when attaching a rebuilt plan to the existing group.
- `src/lib/persistence.test.ts`, existing group/payment tests and focused server/integration tests: only intentional behaviour changes.
- `src/components/TripPlanner.tsx` only if needed to expose final result labels/closed voting consistently.
- Generated migration and database types through the platform tools.

## Checks after approval
- Keep every existing test passing. Add tie tests (including zero votes and equal points with unequal Yes votes), exact-half/odd-headcount defaults, one-stay validation, one flight choice per departure city, deselected activities excluded from totals, set-plan preservation, and preview/final total equality.
- Test finalized/reopened status and My trips synchronization, restoring prior locks, and preserving recorded payments.
- Exercise real server paths: guests cannot lock/reopen; both vote paths reject chosen and Not picked options after finalization; simultaneous vote/lock cannot save a late vote; transaction failure leaves no partial result.
- Browser-check at 390px and desktop: review defaults, manual tie choice, changing estimate, reminder copy, confirm, guest final banner/disabled votes, reopen confirmation/payment warning, and My trips status control.
- Run the full project test command with limited workers and read the fresh typecheck result. Request the independent security review before final browser checks because permissions and transactional writes change.

## Decisions confirmed
- Flight polls: choose one option per departure city where options exist.
- Activity threshold: use everyone invited, including the organizer, covered guests and unclaimed names.

Other limits: clipboard behaviour and native sharing are unchanged; no external messages are sent. Browser checks need a signed-in organizer test session and a separate guest session; no real payments or paid AI calls are needed.
