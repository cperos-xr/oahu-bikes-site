import { NextResponse } from "next/server";
import { getStripe } from "@/lib/booking/stripe-bookings";
import { continueToPayment } from "@/lib/booking/walkup";
import { originFromRequest } from "@/lib/booking/server-utils";

export const dynamic = "force-dynamic";

// The ID check passed: start card checkout.
export async function POST(request, { params }) {
  const { id } = await params;
  if (!getStripe()) return NextResponse.json({ error: "Not set up yet." }, { status: 503 });
  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const { status = 200, ...body } = await continueToPayment({ bikeId: id, token: input?.token, origin: originFromRequest(request) });
    return NextResponse.json(body, { status });
  } catch (err) {
    console.error("[bike checkout]", err);
    return NextResponse.json({ error: "We couldn't start checkout. Please try again in a moment." }, { status: 502 });
  }
}
