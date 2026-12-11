// Server-only. Cloudflare Access sign-in for /admin.
//
// Cloudflare sits in front of the admin hostname (ADMIN_HOST). It asks for a
// one-time email code, lets in only the addresses on the Access policy, then
// forwards the request with a signed token in the Cf-Access-Jwt-Assertion
// header. This file checks that signature, so someone who reaches the site
// some other way (a Vercel preview address, a forged header) is not admin.
//
//   CF_ACCESS_TEAM_DOMAIN  e.g. yourteam.cloudflareaccess.com
//   CF_ACCESS_AUD          the Access application's "Audience (AUD) tag"
//   CF_ACCESS_EMAILS       comma-separated emails allowed in (e.g. OahuEbaikes@gmail.com)
//   ADMIN_HOST             e.g. ebike-admin.xrtech.dev (alert links open /admin here)
//
// With none of these set, /admin keeps using ADMIN_PASSWORD as before.

import { createPublicKey, createVerify } from "node:crypto";

export function accessConfigured() {
  return Boolean(process.env.CF_ACCESS_TEAM_DOMAIN && process.env.CF_ACCESS_AUD && process.env.CF_ACCESS_EMAILS);
}

function teamHost() {
  return String(process.env.CF_ACCESS_TEAM_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

export function adminOrigin() {
  const host = String(process.env.ADMIN_HOST || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return host ? `https://${host}` : null;
}

const b64 = (s) => Buffer.from(s, "base64url");

let keyCache = { at: 0, keys: null };

async function signingKeys() {
  if (keyCache.keys && Date.now() - keyCache.at < 10 * 60 * 1000) return keyCache.keys;
  const res = await fetch(`https://${teamHost()}/cdn-cgi/access/certs`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = await res.json();
  keyCache = { at: Date.now(), keys: keys || [] };
  return keyCache.keys;
}

// Returns the signed-in email, or null. `getKeys` is injectable for tests.
export async function verifyAccessToken(token, { getKeys = signingKeys, now = Date.now() } = {}) {
  try {
    if (!accessConfigured() || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = JSON.parse(b64(parts[0]).toString());
    if (header.alg !== "RS256") return null;

    const jwk = (await getKeys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const ok = createVerify("RSA-SHA256")
      .update(`${parts[0]}.${parts[1]}`)
      .verify(createPublicKey({ key: jwk, format: "jwk" }), b64(parts[2]));
    if (!ok) return null;

    const claims = JSON.parse(b64(parts[1]).toString());
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(process.env.CF_ACCESS_AUD)) return null;
    if (claims.iss !== `https://${teamHost()}`) return null;
    if (!(claims.exp * 1000 > now)) return null;

    const email = String(claims.email || "").toLowerCase();
    const allowed = process.env.CF_ACCESS_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    return email && allowed.includes(email) ? email : null;
  } catch {
    return null;
  }
}
