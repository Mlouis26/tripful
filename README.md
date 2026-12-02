# Tripful

Build a web app called "Bach Trip Planner" that helps plan general group trips.

INPUT FORM (home screen):

- Destination (default: Austin, TX)

- Check-in and check-out dates

- Number of people attending

- Vibe description (free text, e.g. "chill, BBQ, live music, some nightlife")

- Optional budget per person

RESULTS (after submit, use AI to generate):

1. Stays: 4 Airbnb-style options (whole house or large rental that fits the group) and 4 hotel options. For each: name, neighborhood, estimated nightly price, why it fits the vibe, and a link to a prefilled Airbnb/Booking.com/Google search for that area and dates.

2. Activities: 8-10 suggestions matched to the vibe (food, nightlife, outdoors, sports, etc.). For each: name, category, estimated cost per person, and a short description. Let users check off the ones they want.

COST CALCULATOR:

- Users select one stay and any activities.

- Total = (nightly rate x nights) + activity costs x people, plus editable estimates for food, transport, and drinks.

- Show the grand total and the per-person cost, updating live.

- Include an option to have the groom's share split among the other guests.

DESIGN: Modern, mobile-first, fun but clean. Cards for options, a sticky cost summary bar at the bottom.

TECH: Use Lovable AI/Supabase edge function to generate the stay and activity suggestions as structured JSON. Label all prices as estimates. Add a "Save/Share trip" button that generates a shareable link.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://tripful.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d3a86984-ce2d-5996-a047-af1acbfcb6a7).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
