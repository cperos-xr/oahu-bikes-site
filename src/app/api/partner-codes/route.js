// POST /api/partner-codes  {partner, ref?}  ->  {code, percentOff, created}
// For SamServer's call page: makes (or returns) a partner hotel's guest discount code.
// Authorization: Bearer PARTNER_API_SECRET (set in Vercel and in SamServer's .env).

import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { partnerCode } from "@/lib/booking/partner-codes";

export const dynamic = "force-dynamic";

const digest = (s) => createHash("sha256").update(String(s)).digest();

function authorized(request) {
  const secret = (process.env.PARTNER_API_SECRET || "").trim(); // piped into the Vercel CLI it may carry a newline
  if (!secret) return false;
  const got = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return timingSafeEqual(digest(got), digest(secret));
}

export async function POST(request) {
  if (!authorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!String(input?.partner || "").trim()) {
    return NextResponse.json({ error: "Which partner is the code for?" }, { status: 400 });
  }
  try {
    return NextResponse.json(await partnerCode(input.partner, { ref: input.ref || "" }));
  } catch (err) {
    console.error("[partner-codes]", err);
    return NextResponse.json({ error: "Couldn't make the code. Try again in a moment." }, { status: 502 });
  }
}
