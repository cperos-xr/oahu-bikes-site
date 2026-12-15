// Server-only. The one Stripe client every booking module shares.
// (Split out of stripe-bookings.js so the bike registry and the walk-up flow
// can use it without importing each other in a circle.)

import Stripe from "stripe";

export const APP_TAG = "oahu-bike-booking";

let stripeClient;
export function getStripe() {
  // Tests hand in a fake client; nothing sets this in production.
  if (globalThis.__OB_STRIPE__) return globalThis.__OB_STRIPE__;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  stripeClient ??= new Stripe(key, { appInfo: { name: APP_TAG } });
  return stripeClient;
}

export function requireStripe() {
  const stripe = getStripe();
  if (!stripe) throw new Error("STRIPE_SECRET_KEY is not set");
  return stripe;
}
