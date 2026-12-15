import { NextResponse } from "next/server";
import { getStripe, sweepBookings } from "@/lib/booking/stripe-bookings";
import { originFromRequest } from "@/lib/booking/server-utils";
import { sweepWalkups } from "@/lib/booking/walkup";

export const dynamic = "force-dynamic";

// Vercel Cron calls this every 5 minutes (vercel.json). It re-alerts you about
// requests you haven't answered and announces any the webhook missed. Every
// step is recorded in Stripe, so extra calls can't send extra alerts. With
// CRON_SECRET set, Vercel sends it as a Bearer token and anyone else is
// turned away.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getStripe()) return NextResponse.json({ skipped: "STRIPE_SECRET_KEY is not set" });

  try {
    const bookings = await sweepBookings({ origin: originFromRequest(request) });
    const walkups = await sweepWalkups();
    return NextResponse.json({ ...bookings, walkups });
  } catch (err) {
    console.error("[cron bookings]", err);
    return NextResponse.json({ error: "Sweep failed" }, { status: 500 });
  }
}
