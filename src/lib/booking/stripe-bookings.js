// Server-only. Stripe is the booking database: every booking is a Checkout
// Session whose metadata holds the rental window, bike count and pickup spot.
//
//   open session (unexpired)  -> "hold"       bikes held while the customer checks out
//   card authorized           -> "requested"  bikes held; waiting for you to call and confirm
//   captured (paid)           -> "confirmed"  (a hotel that keeps bikes on site is charged at
//                                              checkout, so its bookings land here straight away)
//   complete + processing     -> "pending"    (slow payment methods)
//   authorization cancelled   -> "released"   declined by you, or the 7-day hold expired
//   fully refunded            -> "refunded"   bikes released
//
// The booking's progress (requested / confirmed / declined / ...) is kept in
// the PaymentIntent's metadata as booking_state. Refunding a booking (from
// /admin or the Stripe dashboard) frees its bikes.

import {
  ACKED_REMIND_MINUTES,
  ALARM_AFTER_MINUTES,
  ALARM_EVERY_MINUTES,
  HOLD_MINUTES,
  MAX_ADVANCE_DAYS,
  PHONE,
  POLITE_REPEAT_MINUTES,
  REMIND_HOURS,
  RENTALS,
  getLocation,
  onSiteBikes,
  poolFor,
} from "./config";
import { bikesAvailable, blackoutIntervals, buildQuote, occupancy } from "./availability";
import { formatRange } from "./time";
import { sendCustomerEmail } from "./email";
import { alertOwner } from "./alerts";
import { APP_TAG, getStripe, requireStripe } from "./stripe-client";
import { listBikes, manualRentalIntervals, returnBike } from "./bike-store";

export { APP_TAG, getStripe };
const BLOCKING = new Set(["confirmed", "pending", "requested", "hold"]);
const HELD = new Set(["confirmed", "pending", "requested"]);
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function expanded(value) {
  return value && typeof value === "object" ? value : null;
}

function toBooking(session, now = Date.now()) {
  const m = session.metadata || {};
  if (m.app !== APP_TAG) return null;
  const start = Date.parse(m.start);
  const end = Date.parse(m.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  const pi = expanded(session.payment_intent);
  const charge = expanded(pi?.latest_charge);

  let status;
  if (session.status === "open") status = session.expires_at * 1000 > now ? "hold" : "expired";
  else if (session.status !== "complete") status = "expired";
  else if (pi?.status === "requires_capture") status = "requested";
  else if (pi?.status === "canceled") status = "released";
  else if (charge?.refunded) status = "refunded";
  // A captured card hold is paid even if the session still says "unpaid".
  else if (session.payment_status === "paid" || pi?.status === "succeeded") status = "confirmed";
  else if (pi?.status === "processing") status = "pending";
  else status = "failed";

  const location = getLocation(m.location);
  return {
    id: session.id,
    ref: m.ref || session.id.slice(-8),
    status,
    state: pi?.metadata?.booking_state || null,
    start,
    end,
    bikes: Number(m.bikes) || 1,
    rental: m.rental,
    rentalLabel: m.rental_label || RENTALS[m.rental]?.label || m.rental,
    locationId: m.location || null,
    onSite: onSiteBikes(location) > 0,
    locationName: location?.name || m.location,
    locationAddress: location?.address || "",
    partner: m.partner || null,
    clientId: m.client_id || null,
    // Parked-bike ("walk-up") rentals: one named bike, charged at once, code shown on the confirmation page.
    walkup: m.kind === "walkup",
    bikeId: m.bike_id || null,
    identityId: m.identity || null,
    waiverName: m.waiver_name || "",
    waiverAt: m.waiver_at || "",
    cardFunding: charge?.payment_method_details?.card?.funding || null,
    cardLast4: charge?.payment_method_details?.card?.last4 || null,
    cardBrand: charge?.payment_method_details?.card?.brand || null,
    amountTotal: session.amount_total ?? 0,
    amountDiscount: session.total_details?.amount_discount ?? 0,
    amountRefunded: charge?.amount_refunded ?? 0,
    customer: {
      name: session.customer_details?.name || "",
      email: session.customer_details?.email || "",
      phone: session.customer_details?.phone || "",
    },
    notes: session.custom_fields?.find((f) => f.key === "notes")?.text?.value || "",
    createdAt: session.created * 1000,
    paidAt: charge ? charge.created * 1000 : null,
    remindedAt: Number(pi?.metadata?.reminded_at) || null,
    // How far the alert escalation has got (1 = first polite alert sent) and
    // when you tapped an alert to say you'd seen it.
    alertStep: Number(pi?.metadata?.alert_step) || 1,
    ackedAt: Number(pi?.metadata?.acked_at) || null,
    paymentIntentId: pi?.id || (typeof session.payment_intent === "string" ? session.payment_intent : null),
    livemode: session.livemode,
  };
}

// Every booking recent enough to still matter: anything created within the
// booking horizon (plus the longest rental) could overlap a future window.
export async function listBookings() {
  const stripe = requireStripe();
  const lookbackDays = MAX_ADVANCE_DAYS + RENTALS["multi-day"].maxDays + 7;
  const created = { gte: Math.floor(Date.now() / 1000) - lookbackDays * 86400 };
  const now = Date.now();

  const load = async (status) => {
    const out = [];
    const pages = stripe.checkout.sessions.list({
      status,
      created,
      limit: 100,
      expand: ["data.payment_intent.latest_charge"],
    });
    for await (const session of pages) {
      const booking = toBooking(session, now);
      if (booking) out.push(booking);
    }
    return out;
  };

  const [open, complete] = await Promise.all([load("open"), load("complete")]);
  return [...open, ...complete];
}

export async function getBooking(sessionId) {
  const session = await requireStripe().checkout.sessions.retrieve(sessionId, {
    expand: ["payment_intent.latest_charge"],
  });
  return toBooking(session);
}

// Occupancy windows (no customer details) for the bookings that tie up bikes.
export function busyIntervals(bookings, { excludeClientId, extra = [] } = {}) {
  const busy = [...blackoutIntervals(), ...extra];
  for (const b of bookings) {
    if (!BLOCKING.has(b.status)) continue;
    if (b.status === "hold" && excludeClientId && b.clientId === excludeClientId) continue;
    busy.push({ ...occupancy(b.start, b.end), bikes: b.bikes, pool: poolFor(b.locationId) });
  }
  return busy;
}

function newRef() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return "OB-" + Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
}

function cleanClientId(id) {
  return typeof id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : null;
}

function unavailableMessage(available) {
  if (available <= 0) return "Sorry — those bikes were just booked. Please pick another time.";
  return `Only ${available} bike${available === 1 ? " is" : "s are"} free for that time. Try fewer bikes or another time.`;
}

// Validates, re-checks availability, and starts a Stripe Checkout.
// Returns { url } on success or { status, error, busy? } on failure.
export async function createCheckout(input, origin) {
  const stripe = requireStripe();
  const quote = buildQuote(input);
  if (quote.error) return { status: 400, error: quote.error };

  const clientId = cleanClientId(input.clientId);
  const bookings = await listBookings();

  // A visitor who backed out of checkout shouldn't be blocked by their own hold.
  const mine = bookings.filter((b) => b.status === "hold" && clientId && b.clientId === clientId);
  await Promise.all(mine.map((b) => stripe.checkout.sessions.expire(b.id).catch(() => {})));

  const extra = manualRentalIntervals(await listBikes());
  const busy = busyIntervals(bookings.filter((b) => !mine.includes(b)), { extra });
  const onSite = onSiteBikes(quote.location) > 0;
  const available = bikesAvailable(busy, quote.start, quote.end, poolFor(quote.location.id));
  if (available < quote.bikes) {
    return { status: 409, error: unavailableMessage(available), busy };
  }

  const ref = newRef();
  const when = formatRange(quote.start, quote.end);
  const metadata = {
    app: APP_TAG,
    ref,
    rental: quote.rental,
    rental_label: quote.rentalLabel,
    start: new Date(quote.start).toISOString(),
    end: new Date(quote.end).toISOString(),
    days: String(quote.days),
    bikes: String(quote.bikes),
    location: quote.location.id,
    ...(input.partner && quote.location.id === input.partner ? { partner: input.partner } : {}),
    ...(clientId ? { client_id: clientId } : {}),
  };

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    submit_type: "book",
    client_reference_id: ref,
    line_items: [
      {
        quantity: quote.bikes,
        price_data: {
          currency: "usd",
          unit_amount: quote.pricePerBike,
          product_data: {
            name: `E-bike rental — ${quote.rentalLabel}`,
            description: `${when} (Hawaii time) · Pickup: ${quote.location.name}`,
          },
        },
      },
    ],
    metadata,
    // Hotel guest codes (PARKSHORE10...), made from SamServer through /api/partner-codes.
    allow_promotion_codes: true,
    payment_intent_data: {
      // Authorize only. You capture (charge) it from /admin once you've
      // talked to the customer, or cancel it to release the hold. A hotel
      // that keeps bikes on site is charged now: the guest picks up the key
      // without waiting for a call.
      capture_method: onSite ? "automatic" : "manual",
      metadata,
      description: `Oahu.BIKE ${ref}: ${quote.bikes} × ${quote.rentalLabel}, ${when}`,
    },
    phone_number_collection: { enabled: true },
    custom_fields: [
      {
        key: "notes",
        label: { type: "custom", custom: "Where are you staying?" },
        type: "text",
        optional: true,
        text: { maximum_length: 200 },
      },
    ],
    custom_text: {
      submit: {
        message: onSite
          ? `You're charged now. Show your booking number at the ${quote.location.name} front desk or valet to get your key.`
          : `Your card is only authorized now, not charged. We'll call or text you from ${PHONE} to confirm, and you're charged when we do. If we can't make it work, the hold is released.`,
      },
    },
    // Stripe requires at least 30 minutes; the extra minute avoids edge rejections.
    expires_at: Math.floor(Date.now() / 1000) + (HOLD_MINUTES + 1) * 60,
    success_url: `${origin}/book/confirmed?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/book?cancelled=1`,
  });

  return { url: session.url };
}

// Runs once checkout completes (from the webhook, the reminder sweep, or the
// confirmation page when there's no webhook). Checks the bikes are still
// free, then marks the booking as a request and alerts you. If two people
// asked for the last bikes at the same moment, the later card hold is
// released automatically.
export async function finalizeBooking(sessionId, { origin, now = Date.now() } = {}) {
  const stripe = requireStripe();
  const booking = await getBooking(sessionId);
  if (!booking || booking.state || booking.walkup) return booking; // parked-bike rentals finish in walkup.js
  if (booking.status !== "requested" && booking.status !== "confirmed") return booking;

  const firstIn = (b) =>
    (b.paidAt ?? b.createdAt) - (booking.paidAt ?? booking.createdAt) || (b.id < booking.id ? -1 : 1);
  const earlier = (await listBookings()).filter((b) => b.id !== booking.id && HELD.has(b.status) && firstIn(b) < 0);
  const fits =
    bikesAvailable(busyIntervals(earlier), booking.start, booking.end, poolFor(booking.locationId)) >= booking.bikes;

  if (fits) {
    // "confirmed" only for an older, already-charged booking.
    const state = booking.status === "requested" ? "requested" : "confirmed";
    // reminded_at starts the reminder clock now, not at checkout, so a
    // request announced late by the sweep isn't re-alerted a minute later.
    await stripe.paymentIntents.update(booking.paymentIntentId, {
      metadata: { booking_state: state, reminded_at: String(now), alert_step: "1" },
    });
    booking.state = state;
    await Promise.all([sendCustomerEmail(state, booking), alertOwner(state, booking, { origin })]);
    return booking;
  }

  await stripe.paymentIntents.update(booking.paymentIntentId, { metadata: { booking_state: "overbooked" } });
  if (booking.status === "requested") {
    await stripe.paymentIntents.cancel(booking.paymentIntentId, {}, { idempotencyKey: `overbooked-${booking.id}` });
    Object.assign(booking, { status: "released", state: "overbooked", amountRefunded: 0 });
  } else {
    await stripe.refunds.create(
      {
        payment_intent: booking.paymentIntentId,
        reason: "requested_by_customer",
        metadata: { app: APP_TAG, ref: booking.ref, why: "overbooked" },
      },
      { idempotencyKey: `overbooked-${booking.id}` }
    );
    Object.assign(booking, { status: "refunded", state: "overbooked", amountRefunded: booking.amountTotal });
  }
  await Promise.all([sendCustomerEmail("overbooked", booking), alertOwner("overbooked", booking, { origin })]);
  return booking;
}

// Tapping an alert: you've seen the request, so stop the alarm escalation.
// Confirming or declining still happens in /admin.
export async function acknowledgeBooking(sessionId, { now = Date.now() } = {}) {
  const stripe = requireStripe();
  const booking = await getBooking(sessionId);
  if (!booking) return null;
  if (booking.status === "requested" && !booking.ackedAt) {
    // reminded_at restarts the clock so the first polite reminder comes an
    // hour after you tapped, not straight away.
    await stripe.paymentIntents.update(booking.paymentIntentId, {
      metadata: { acked_at: String(now), reminded_at: String(now) },
    });
    Object.assign(booking, { ackedAt: now, remindedAt: now });
  }
  return booking;
}

// Admin confirm: you've talked to the customer, so charge the card.
export async function confirmBooking(sessionId, { origin } = {}) {
  const stripe = requireStripe();
  const booking = await getBooking(sessionId);
  if (!booking) throw new Error(`No booking for ${sessionId}`);
  if (booking.status !== "requested") return booking;

  await stripe.paymentIntents.capture(booking.paymentIntentId, {}, { idempotencyKey: `capture-${booking.id}` });
  await stripe.paymentIntents.update(booking.paymentIntentId, { metadata: { booking_state: "confirmed" } });
  Object.assign(booking, { status: "confirmed", state: "confirmed" });
  await Promise.all([sendCustomerEmail("confirmed", booking), alertOwner("confirmed", booking, { origin })]);
  return booking;
}

// Admin decline: release the card hold. Nothing was charged, so there's no
// refund and no Stripe fee.
export async function declineBooking(sessionId, { origin } = {}) {
  const stripe = requireStripe();
  const booking = await getBooking(sessionId);
  if (!booking) throw new Error(`No booking for ${sessionId}`);
  if (booking.status !== "requested") return booking;

  await stripe.paymentIntents.update(booking.paymentIntentId, { metadata: { booking_state: "declined" } });
  await stripe.paymentIntents.cancel(booking.paymentIntentId, {}, { idempotencyKey: `decline-${booking.id}` });
  Object.assign(booking, { status: "released", state: "declined" });
  await Promise.all([sendCustomerEmail("declined", booking), alertOwner("declined", booking, { origin })]);
  return booking;
}

// Admin cancel: release an unpaid checkout hold or card hold, or fully refund
// a confirmed booking.
export async function cancelBooking(sessionId, { origin } = {}) {
  const stripe = requireStripe();
  const booking = await getBooking(sessionId);
  if (!booking) throw new Error(`No booking for ${sessionId}`);

  if (booking.status === "hold") {
    await stripe.checkout.sessions.expire(sessionId);
    return booking;
  }
  if (booking.status === "requested") return declineBooking(sessionId, { origin });
  if (booking.status !== "confirmed" && booking.status !== "pending") return booking;

  await stripe.refunds.create(
    {
      payment_intent: booking.paymentIntentId,
      reason: "requested_by_customer",
      metadata: { app: APP_TAG, ref: booking.ref, why: "cancelled" },
    },
    { idempotencyKey: `cancel-${booking.id}` }
  );
  await stripe.paymentIntents.update(booking.paymentIntentId, { metadata: { booking_state: "cancelled" } });
  Object.assign(booking, { status: "refunded", state: "cancelled", amountRefunded: booking.amountTotal });
  if (booking.walkup && booking.bikeId) await returnBike(booking.bikeId).catch((err) => console.error("[cancel walkup]", err));
  await Promise.all([sendCustomerEmail("cancelled", booking), alertOwner("cancelled", booking, { origin })]);
  return booking;
}

function hawaiiHour(ms) {
  return new Date(ms - 10 * 60 * 60 * 1000).getUTCHours();
}

// Run every few minutes by the cron (/api/cron/bookings). Safe to run as often
// as you like: each step records what it did in Stripe, so nothing repeats
// early.
//   - a request the webhook never announced gets announced now
//   - a request you haven't seen escalates: a second polite alert, then a
//     critical alarm repeated until you tap one (see config.js)
//   - a request you've seen but not answered gets a polite reminder every
//     ACKED_REMIND_MINUTES during REMIND_HOURS, Hawaii time
//   - a card hold that expired unanswered (Stripe drops them after 7 days)
//     tells you and the customer
export async function sweepBookings({ origin, now = Date.now() } = {}) {
  const stripe = requireStripe();
  const hour = hawaiiHour(now);
  const awake = hour >= REMIND_HOURS.from && hour < REMIND_HOURS.to;
  const done = { announced: [], reminded: [], alarmed: [], expired: [] };
  // The cron runs every 5 minutes and never lands exactly on time, so allow
  // a minute of slack or every step would slip a whole run.
  const due = (since, minutes) => now - since >= (minutes - 1) * 60 * 1000;

  for (const b of await listBookings()) {
    if (b.walkup) continue; // walkup.js handles these
    if (b.status === "requested" && !b.state) {
      await finalizeBooking(b.id, { origin, now });
      done.announced.push(b.ref);
    } else if (b.status === "requested" && b.state === "requested" && b.end > now) {
      const last = b.remindedAt || b.paidAt || b.createdAt;
      let kind = null;
      let step = b.alertStep;
      if (b.ackedAt) {
        if (awake && due(last, ACKED_REMIND_MINUTES)) kind = "reminder";
      } else if (step <= 1) {
        if (due(last, POLITE_REPEAT_MINUTES)) [kind, step] = ["reminder", 2];
      } else if (step === 2) {
        if (due(last, ALARM_AFTER_MINUTES)) [kind, step] = ["alarm", 3];
      } else if (due(last, ALARM_EVERY_MINUTES)) {
        [kind, step] = ["alarm", step + 1];
      }
      if (!kind) continue;
      await stripe.paymentIntents.update(b.paymentIntentId, {
        metadata: { reminded_at: String(now), alert_step: String(step) },
      });
      await alertOwner(kind, b, { origin });
      done[kind === "alarm" ? "alarmed" : "reminded"].push(b.ref);
    } else if (b.status === "released" && b.state === "requested") {
      await stripe.paymentIntents.update(b.paymentIntentId, { metadata: { booking_state: "expired" } });
      b.state = "expired";
      await Promise.all([sendCustomerEmail("expired", b), alertOwner("expired", b, { origin })]);
      done.expired.push(b.ref);
    }
  }
  return done;
}
