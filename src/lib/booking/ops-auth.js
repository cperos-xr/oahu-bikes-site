// Server-only. Bearer-token check for the owner's automation (Hermes) calling
// /api/ops. OPS_API_SECRET lives in Vercel and in Hermes's environment, never
// in code. With it unset, /api/ops is shut.

import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s) => createHash("sha256").update(String(s)).digest();

export function opsAuthorized(request) {
  const secret = (process.env.OPS_API_SECRET || "").trim(); // may carry a newline if piped into the Vercel CLI
  if (!secret) return false;
  const got = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  return timingSafeEqual(digest(got), digest(secret));
}
