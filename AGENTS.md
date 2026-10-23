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
- Shared trips are stored as one JSON snapshot per row in `trips` (public read/insert by UUID); share links need no accounts.
- Cost math lives in src/lib/trip.ts `calcTotals` with tests in trip.test.ts; UI never duplicates the formula.
- Trip type ("bachelor" | "group" | "couples") lives on `TripInput.tripType`. Old shared-trip snapshots predate it and must keep loading: `tripTypeLabel` falls back to "group trip". Keep the `groomFree` field name for snapshot compatibility; only its UI label varies by trip type.
