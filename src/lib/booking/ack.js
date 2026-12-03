// Server-only. The "I've seen it" link in booking alerts. Tapping the alert
// opens /api/bookings/ack, which stops the alarm escalation for that request
// and forwards you to /admin. The link is signed so nobody else can silence
// your alarm by guessing a booking id.

import { createHmac, timingSafeEqual } from "node:crypto";

function key() {
  return process.env.ADMIN_PASSWORD || process.env.STRIPE_SECRET_KEY || "";
}

export function ackSignature(sessionId) {
  return createHmac("sha256", key()).update(`ack:${sessionId}`).digest("hex").slice(0, 32);
}

export function validAck(sessionId, sig) {
  if (!key() || !sessionId || typeof sig !== "string") return false;
  const want = Buffer.from(ackSignature(sessionId));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function ackUrl(origin, sessionId) {
  const base = (origin || process.env.SITE_URL || "https://www.oahu.bike").replace(/\/+$/, "");
  return `${base}/api/bookings/ack?id=${encodeURIComponent(sessionId)}&sig=${ackSignature(sessionId)}`;
}
