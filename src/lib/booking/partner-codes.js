// Server-only. Guest discount codes for partner hotels and tour companies (PARKSHORE10...).
// SamServer's call page asks for one (POST /api/partner-codes); the rep emails it to the hotel,
// guests type it at checkout, and the Stripe dashboard shows every booking each code brought in,
// which is what the partner's share is worked out from.
//
// Every code hangs off one coupon, so changing the discount (PARTNER_DISCOUNT_PERCENT) makes a
// new coupon for the codes made after it; codes already sent keep the discount they were sent with.

import { getStripe } from "./stripe-bookings";

const DROP_WORDS = new Set([
  "THE", "HOTEL", "HOTELS", "RESORT", "RESORTS", "AND", "SPA", "BEACH", "WAIKIKI", "HONOLULU", "OAHU", "INN",
  "SUITES", "LLC", "INC", "CO", "COMPANY", "TOURS", "TOUR", "COLLECTION", "AUTOGRAPH", "AT",
]);

export function discountPercent() {
  const n = Number(process.env.PARTNER_DISCOUNT_PERCENT || 10);
  return Number.isFinite(n) && n > 0 && n < 100 ? Math.round(n) : 10;
}

// "Park Shore Waikiki" -> "PARKSHORE10"; "The Laylow, Autograph Collection" -> "LAYLOW10".
export function codeFor(partner, percent = discountPercent()) {
  const words = String(partner || "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !DROP_WORDS.has(w));
  const base = (kept.length ? kept : words).join("").slice(0, 12) || "GUEST";
  return `${base}${percent}`;
}

async function couponFor(stripe, percent) {
  const id = `partner-guest-${percent}`;
  try {
    return await stripe.coupons.retrieve(id);
  } catch (err) {
    if (err?.statusCode !== 404 && err?.code !== "resource_missing") throw err;
    return stripe.coupons.create({ id, percent_off: percent, duration: "once", name: `Partner guest ${percent}% off` });
  }
}

// The partner's code: the one already made for it, or a new one. Returns { code, percentOff, created }.
export async function partnerCode(partner, { source = "samserver", ref = "" } = {}) {
  const stripe = getStripe();
  if (!stripe) throw new Error("STRIPE_SECRET_KEY is not set");
  const name = String(partner || "").trim().slice(0, 120);
  if (!name) throw new Error("partner name required");
  const percent = discountPercent();
  const coupon = await couponFor(stripe, percent);
  const wanted = codeFor(name, percent);
  for (let n = 0; n < 20; n += 1) {
    const code = n === 0 ? wanted : `${wanted}${n + 1}`;
    const found = (await stripe.promotionCodes.list({ code, limit: 1 })).data[0];
    if (found) {
      if (found.metadata?.partner === name && found.active) {
        return { code: found.code, percentOff: percent, created: false };
      }
      continue; // taken by another partner (or switched off): try the next number
    }
    const made = await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: coupon.id },
      code,
      metadata: { partner: name, source, ref: String(ref).slice(0, 100) },
    });
    return { code: made.code, percentOff: percent, created: true };
  }
  throw new Error("no free code for this partner");
}
