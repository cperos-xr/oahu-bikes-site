import { NextResponse } from "next/server";
import { getBike, publicBike } from "@/lib/booking/bike-store";
import { getStripe } from "@/lib/booking/stripe-bookings";

export const dynamic = "force-dynamic";

// Public: is this bike out for rent right now? Never includes the lockbox code or the renter.
export async function GET(_request, { params }) {
  const { id } = await params;
  if (!getStripe()) return NextResponse.json({ error: "Not set up yet." }, { status: 503 });
  try {
    const bike = await getBike(id);
    if (!bike) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(publicBike(bike), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[bike status]", err);
    return NextResponse.json({ error: "Couldn't load this bike." }, { status: 502 });
  }
}
