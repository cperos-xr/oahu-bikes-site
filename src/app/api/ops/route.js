// The owner's automation (Hermes) talks to the bikes here.
//   GET  /api/ops                     today's picture: every bike, lockbox codes, pickups, walk-ups
//   GET  /api/ops?checklist=morning   (or evening) the checklist text
//   POST /api/ops {action, bikes, spot, until, combo, combos, days, until, who, note}
//        actions: activate, deactivate, move, code, rent, return
// Authorization: Bearer OPS_API_SECRET. Codes are in the responses, so never log them.

import { NextResponse } from "next/server";
import { buildChecklist, daySummary, runBikeAction } from "@/lib/booking/bike-ops";
import { opsAuthorized } from "@/lib/booking/ops-auth";
import { getStripe } from "@/lib/booking/stripe-bookings";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

function guard(request) {
  if (!opsAuthorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!getStripe()) return NextResponse.json({ error: "Stripe isn't set up." }, { status: 503 });
  return null;
}

export async function GET(request) {
  const denied = guard(request);
  if (denied) return denied;
  try {
    const kind = new URL(request.url).searchParams.get("checklist");
    if (kind === "morning" || kind === "evening") return NextResponse.json(await buildChecklist(kind), noStore);
    return NextResponse.json(await daySummary(), noStore);
  } catch (err) {
    console.error("[ops get]", err);
    return NextResponse.json({ error: "Couldn't load the bikes." }, { status: 502 });
  }
}

export async function POST(request) {
  const denied = guard(request);
  if (denied) return denied;
  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const { action, ...args } = input || {};
    const result = await runBikeAction(String(action || ""), args);
    return NextResponse.json({ ...result, summary: await daySummary() }, noStore);
  } catch (err) {
    console.error("[ops post]", err);
    return NextResponse.json({ error: "That didn't go through. Try again." }, { status: 502 });
  }
}
