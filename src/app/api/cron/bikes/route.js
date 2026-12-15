import { NextResponse } from "next/server";
import { buildChecklist } from "@/lib/booking/bike-ops";
import { notifyOwner } from "@/lib/booking/alerts";
import { getStripe } from "@/lib/booking/stripe-bookings";

export const dynamic = "force-dynamic";

// Vercel Cron (vercel.json): the morning "which bikes go out today?" and the
// evening "bring them in" checklists, sent to Bark and Discord.
//   /api/cron/bikes?kind=morning   7:00 AM Hawaii
//   /api/cron/bikes?kind=evening   5:00 PM Hawaii
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getStripe()) return NextResponse.json({ skipped: "STRIPE_SECRET_KEY is not set" });
  const kind = new URL(request.url).searchParams.get("kind") === "evening" ? "evening" : "morning";
  try {
    const { title, lines } = await buildChecklist(kind);
    await notifyOwner({ title, lines });
    return NextResponse.json({ sent: kind });
  } catch (err) {
    console.error("[cron bikes]", err);
    return NextResponse.json({ error: "Checklist failed" }, { status: 500 });
  }
}
