import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getTrip } from "@/lib/trip.functions";
import { tripTypeLabel } from "@/lib/trip";
import { TripPlanner } from "@/components/TripPlanner";

export const Route = createFileRoute("/trip/$id")({
  loader: async ({ params }) => {
    const trip = await getTrip({ data: { id: params.id } }).catch(() => null);
    if (!trip) throw notFound();
    return { trip };
  },
  head: ({ loaderData }) => {
    const dest = loaderData?.trip.input.destination;
    const label = tripTypeLabel(loaderData?.trip.input.tripType);
    const title = dest ? `${label.charAt(0).toUpperCase()}${label.slice(1)} to ${dest} — Tripful` : "Shared trip — Tripful";
    const description = dest
      ? `Stays, activities and the per-person cost for a ${label} to ${dest}.`
      : "A shared group trip plan.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  notFoundComponent: TripNotFound,
  component: SharedTrip,
});

function SharedTrip() {
  const { trip } = Route.useLoaderData();
  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-5xl px-4 pt-4">
        <Link to="/" className="text-sm font-semibold text-primary">← Plan your own trip</Link>
      </div>
      <TripPlanner initial={trip} />
    </main>
  );
}

function TripNotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <h1 className="text-3xl font-extrabold">Trip not found</h1>
        <Link to="/" className="mt-4 inline-block font-semibold text-primary">Plan a new trip →</Link>
      </div>
    </main>
  );
}
