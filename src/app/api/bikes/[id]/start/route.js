import { NextResponse } from "next/server";
import { CONTACT_EMAIL } from "@/lib/booking/config";
import { getStripe } from "@/lib/booking/stripe-bookings";
import { startWalkup } from "@/lib/booking/walkup";
import { originFromRequest } from "@/lib/booking/server-utils";

export const dynamic = "force-dynamic";

// The rider signed the waiver and chose a length: send them to the ID check.
export async function POST(request, { params }) {
  const { id } = await params;
  if (!getStripe()) {
    return NextResponse.json({ error: `Renting by QR code isn't switched on yet. Email ${CONTACT_EMAIL}.` }, { status: 503 });
  }
  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    const { status = 200, ...body } = await startWalkup(
      { bikeId: id, rental: input?.rental, waiverName: input?.waiverName, agreed: input?.agreed, ip, origin: originFromRequest(request) }
    );
    return NextResponse.json(body, { status });
  } catch (err) {
    console.error("[bike start]", err);
    return NextResponse.json({ error: "We couldn't start that. Please try again in a moment." }, { status: 502 });
  }
}
