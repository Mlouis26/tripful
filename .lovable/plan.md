# Invite your group before the plan is built

## What you get

After signing in at the end of step 2, a "Who's coming?" panel appears above the Build button. The organizer adds guests, shares one invite link, and builds the plan whenever they like. The same link and the same group carry on after the plan exists.

## How it works today (checked in the code)

- A group is created only from a finished plan: `createGroup` requires a full trip and stores it in the group.
- A group has no link to the saved trip it came from and no link to an account. The organizer is recognised only by a secret kept in that browser.
- Guests join by typing any name; there are no placeholder names.
- The split supports one free person only (the "goes free" switch plus one chosen guest in Payments).

## The main question: one group, created before the plan

```text
Home form answers ──► group created (plan not ready) ──► invite link shared
                                   │
            guests join with a name, see "plan is on its way"
                                   │
Build my trip ──► plan is written INTO THE SAME group ──► link shows the plan
```

1. Each group remembers which saved trip it belongs to and which account owns it. The database allows only one group per saved trip, so a second one cannot be created, even by a double click or from another device.
2. The group is made by a single "get or create" step. Every entry point uses it: the new panel, and the "Invite group" button on the trip page. If the trip already has a group, it is returned; otherwise it is created.
3. Before the plan exists, the group holds a starter version of the trip made from the form answers (destination, dates, trip type, headcount) with no stays or activities, marked "plan not ready". Nothing existing breaks, because the group always holds a valid trip.
4. Build my trip: the plan is generated exactly as today, then saved into that group and marked ready. If nobody was invited, no group is created and building works as today.
5. The group is created lazily, on the first guest added or the first Copy / Share / Text tap, so "Skip, I'll invite later" leaves nothing behind.
6. Guests who open the link before the plan is ready can join and see the destination, dates and who is coming, with a "Your organizer is still building the plan" note. Voting and costs appear once it is ready.

## The panel ("Who's coming?")

- Organizer name, prefilled from the account's display name.
- Add guests one at a time: name (required, trimmed, max 40) and optional US number, formatted as typed, 10 digits required when given. Duplicate names (including the organizer's) and duplicate numbers are refused. Maximum 50, checked on the server too.
- Under the phone field: "Only you can see numbers. They're used to text invites from your own phone."
- Running headcount (organizer plus guests). Once at least one guest is listed, the People field follows the headcount.
- Per guest: rename, remove, "Covered by the group" switch, and "Text invite" when they have a number.
- Sharing: Copy link, Share (phone share menu when available, hidden otherwise), "Text everyone with a number". All texts open the phone's own messages app; Tripful sends nothing.
- "Skip, I'll invite later" link.
- Phone width: single column, 44px-plus tap targets, full-width buttons.
- The trip page's "Invite group" button opens this same panel for the same group.

## Joining from the link

- The join screen lists unclaimed names as large buttons ("That's me") plus "I'm not on the list" to type a new name. Picking a name claims it; a new name is added to the guest list. Nobody is counted twice.
- Still just a name, no account, no phone number. Guests get no AI features; build and regenerate stay organizer-only and signed-in (already enforced on the server).
- Guests receive names only: never numbers, never who has or hasn't a number.

## Cost split

- Per person = total divided by (headcount minus covered guests), never less than 1 payer.
- Trips without a guest list keep today's "goes free" switch unchanged, so old trips and shared links total exactly as before.
- In Payments, covered guests owe $0 for the shared costs. The organizer can never be covered (existing rule).

## Privacy and safety

- Numbers live only on the guest list table. Row-level security lets only the signed-in owner of that group read or change rows; the public group lookup never selects the number column.
- Numbers are removed when the guest is removed, when the group is removed, and when the saved trip or the account is deleted.
- Numbers are not put in the autosaved draft, browser storage, share snapshots, the assistant's context or any log line. All guest-list calls are POST with generic error messages.
- Server checks repeat every rule: name length, 10-digit US number, duplicates, the 50 cap, ownership.

## Database changes (all additive)

- `trip_groups`: add `owner_user_id`, `source_trip_id` (unique when set), `plan_ready` (default true, so existing groups are unaffected).
- New table `group_guests`: group, owner, name, phone (optional), covered, the member who claimed it (optional), created time. Unique name per group (case-insensitive), unique number per group. Removed automatically with its group. Owner-only row-level security.
- A database rule that clears a group's numbers when its saved trip is deleted.

## Files I expect to change

- New: `src/lib/guests.ts` (pure rules: phone formatting, validation, duplicates, cap, headcount, payers, text-message links) and `src/lib/guests.test.ts`
- New: `src/lib/guests.functions.ts` (signed-in organizer: get-or-create group, list/add/rename/remove/cover guests, attach plan)
- New: `src/components/GuestListPanel.tsx`
- `src/components/InviteGroup.tsx` (opens the panel instead of creating a group)
- `src/routes/index.tsx` (panel above Build, headcount into People, attach plan after build)
- `src/routes/group.$id.tsx` (pick-your-name join screen, "plan on its way" view, organizer's guest list)
- `src/lib/group.functions.ts`, `src/lib/group.ts` (unclaimed names, claiming, plan-ready flag, headcount)
- `src/lib/trip.ts`, `src/lib/payments.ts`, `src/components/TripPlanner.tsx`, `src/components/PaymentsPanel.tsx` (covered guests in the split)
- Tests: `trip.test.ts`, `payments.test.ts`, `group.test.ts` updated or extended; all existing tests kept passing
- One database migration; `AGENTS.md` gets one line on the one-group-per-trip rule

## Tests to add

- $1,000 shared by 5 with 1 covered is $250 each; nobody covered is $200; everyone-but-one covered never divides by zero.
- Phone formatting while typing, 10-digit rule, blank allowed.
- Duplicate names (case and spacing, organizer's name included), duplicate numbers, the 50 cap.
- Text links for one guest and for everyone with a number.

## Things I'm unsure about

1. **Rate limits.** Lovable Cloud has no built-in rate limiter. I can add a simple one of my own: count what an account created in the last hour (for example 10 groups and 200 guest adds per hour) and refuse beyond that. It is a basic guard, not abuse-proof protection. Please confirm you want this version.
2. **Group text.** One link that opens a text to several numbers behaves differently on iPhone and Android, and some Android messaging apps ignore the extra numbers. I'll build both formats, but it can only be truly confirmed on real phones, not in my test browser.
3. **People field.** I plan to make it follow the headcount as soon as one guest is listed. If you'd rather type a bigger number than the names listed so far (say 8 coming, 3 named), tell me and I'll use whichever is larger.
4. **People joining later.** A new name joining from the link raises the headcount and changes everyone's share. I assume that's wanted.
5. **Removing someone who already joined.** I plan to allow it only while they have no recorded payments; otherwise the organizer removes the payments first.
6. **Old groups.** Groups made before this change aren't tied to an account. When their organizer opens the panel signed in, on the browser that created the group, I'd attach the group to their account so the guest list works there too.
7. **After building.** Today, inviting takes the organizer to the group page, which becomes the live copy of the plan. I'd keep that: if a group exists when the plan is built, the organizer lands on the group page.
8. **Another device.** The organizer's secret lives in one browser. Signing in elsewhere will issue a fresh one for the owner, which signs the old browser out of organizer mode until it reloads.

## Checks after building

Sign in, add guests with and without numbers, try duplicate and 11th-digit cases, copy and share the link, skip, build the plan, confirm the link still opens the same group, then open it in a private window, join by picking a name and by adding a new one, and confirm no numbers appear anywhere in what the guest's browser receives. All at phone width and desktop width, plus the full test run and typecheck.
