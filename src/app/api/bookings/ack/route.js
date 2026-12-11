import { NextResponse } from "next/server";
import { acknowledgeBooking, getStripe } from "@/lib/booking/stripe-bookings";
import { validAck } from "@/lib/booking/ack";
import { originFromRequest } from "@/lib/booking/server-utils";
import { adminOrigin } from "@/lib/booking/cf-access";

export const dynamic = "force-dynamic";

// Opened by tapping a booking alert: stops the alarm for that request, then
// shows /admin so you can call the customer and confirm or decline.
export async function GET(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const origin = adminOrigin() || originFromRequest(request);
  if (getStripe() && validAck(id, url.searchParams.get("sig"))) {
    try {
      const b = await acknowledgeBooking(id);
      if (b) return NextResponse.redirect(`${origin}/admin?seen=${encodeURIComponent(b.ref)}`, 303);
    } catch (err) {
      console.error("[ack]", err);
    }
  }
  return NextResponse.redirect(`${origin}/admin`, 303);
}
