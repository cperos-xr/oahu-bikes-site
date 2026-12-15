// Server-only. Renting a parked bike by scanning its QR code (/bike/<number>).
//
//   1. The bike page checks the bike is switched on today and free.
//   2. The rider signs the waiver (typed full name) and starts the ID check.   startWalkup()
//   3. Stripe Identity checks a photo ID plus a selfie, then sends them back.  checkVerification()
//   4. They pay on Stripe Checkout. The card is only AUTHORIZED at first.       continueToPayment()
//   5. Once the card is in, we check it's a real credit/debit card (not prepaid),     finalizeWalkup()
//      claim the bike, capture the money, and only then show the lockbox code.
//   6. When they're back they tap "I returned it" and the bike opens up again.   returnWalkup()
//
// A walk-up rental is an ordinary booking (a Checkout Session with kind=walkup
// in its metadata), so it shows in /admin and counts against the fleet for
// online bookings like any other.

import { randomBytes } from "node:crypto";
import {
  CARD_FUNDING_ALLOWED,
  HOLD_MINUTES,
  ID_CHECK_VALID_MINUTES,
  PHONE,
  REQUIRE_ID_CHECK,
  RENTALS,
  RIDER_MIN_AGE,
  WALKUP_RENTALS,
  getLocation,
} from "./config";
import { APP_TAG, requireStripe } from "./stripe-client";
import {
  bikeState,
  claimBike,
  getBike,
  listBikes,
  manualRentalIntervals,
  returnBike,
  spotName,
  updateBikeFields,
} from "./bike-store";
import { busyIntervals, getBooking, listBookings } from "./stripe-bookings";
import { bikesAvailable } from "./availability";
import { WAIVER_VERSION } from "./waiver";
import { formatClock, formatDate, formatMoney, formatRange } from "./time";
import { notifyOwner } from "./alerts";
import { sendWalkupEmail } from "./email";

const HOUR_MS = 60 * 60 * 1000;

// What a rider is told when a bike can't be rented. Plain words, no jargon.
export function unavailableReason(state) {
  return {
    out: "This bike is out on a ride right now.",
    off: "This bike isn't out for rent today.",
    closed: "This bike is done for the day.",
  }[state] || "This bike isn't available right now.";
}

export function walkupQuote(rental, now = Date.now()) {
  const r = RENTALS[rental];
  if (!r || !WALKUP_RENTALS.includes(rental)) return { error: "Please choose Half-Day or 24-Hour." };
  return { rental, label: r.label, start: now, end: now + r.hours * HOUR_MS, price: r.pricePerBike };
}

function cleanName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

// Looks like a full legal name: at least two words.
export function plausibleFullName(name) {
  const parts = cleanName(name).split(" ").filter((p) => p.length > 0);
  return parts.length >= 2 && parts.every((p) => p.length >= 1) && cleanName(name).length >= 5;
}

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

// Does the name on the card line up with the name on the ID? Loose on purpose:
// middle names and order don't matter, but first and last should both appear.
export function namesMatch(a, b) {
  const x = fold(a);
  const y = fold(b);
  if (!x.length || !y.length) return null; // can't tell
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const firstLast = new Set([short[0], short[short.length - 1]]);
  return [...firstLast].every((t) => long.includes(t));
}

// An open checkout for this bike (someone is paying right now). Open sessions
// are few, so this is a cheap lookup.
export async function openHoldFor(bikeId, { exceptSession } = {}) {
  const stripe = requireStripe();
  const open = await stripe.checkout.sessions.list({ status: "open", limit: 50 });
  const now = Date.now();
  const held = open.data.find(
    (s) =>
      s.metadata?.app === APP_TAG &&
      s.metadata?.kind === "walkup" &&
      s.metadata?.bike_id === String(bikeId) &&
      s.id !== exceptSession &&
      s.expires_at * 1000 > now
  );
  return held ? { session: held.id, until: held.expires_at * 1000 } : null;
}

// Is there room in the fleet for this rental? A confirmed booking might need
// every bike tomorrow morning, and a 24-hour rental now would cut into it.
async function fleetHasRoom(quote) {
  const [bookings, bikes] = await Promise.all([listBookings(), listBikes()]);
  const busy = busyIntervals(bookings, { extra: manualRentalIntervals(bikes) });
  return bikesAvailable(busy, quote.start, quote.end, "fleet") >= 1;
}

// ---- Step 2: waiver + ID check ---------------------------------------------

export async function startWalkup({ bikeId, rental, waiverName, agreed, ip, origin }, now = Date.now()) {
  if (agreed !== true) return { status: 400, error: "Please agree to the rental agreement." };
  if (!plausibleFullName(waiverName)) {
    return { status: 400, error: "Please type your full name (first and last) as your signature." };
  }
  const bike = await getBike(bikeId);
  if (!bike) return { status: 404, error: "We couldn't find that bike." };
  const state = bikeState(bike, now);
  if (state !== "parked") return { status: 409, error: unavailableReason(state) };

  const quote = walkupQuote(rental, now);
  if (quote.error) return { status: 400, error: quote.error };
  if (await openHoldFor(bikeId)) {
    return { status: 409, error: "Someone is paying for this bike right now. Please try again in a few minutes." };
  }
  if (!(await fleetHasRoom(quote))) {
    return {
      status: 409,
      error: `A booking needs every bike soon, so this one can't go out for that long. Try a shorter rental or call or text ${PHONE}.`,
    };
  }

  const waiver = {
    waiver_name: cleanName(waiverName),
    waiver_at: new Date(now).toISOString(),
    waiver_v: WAIVER_VERSION,
    waiver_ip: String(ip || "").slice(0, 60),
  };

  if (!REQUIRE_ID_CHECK) {
    return createWalkupCheckout({ bike, quote, waiver, identity: null, origin, now });
  }

  const stripe = requireStripe();
  const token = randomBytes(18).toString("base64url");
  try {
    const vs = await stripe.identity.verificationSessions.create({
      type: "document",
      options: {
        document: {
          require_matching_selfie: true,
          require_live_capture: true,
          allowed_types: ["driving_license", "passport", "id_card"],
        },
      },
      client_reference_id: token,
      metadata: { app: APP_TAG, kind: "walkup", bike_id: String(bikeId), rental, ...waiver },
      return_url: `${origin}/bike/${bikeId}/verified?t=${token}`,
    });
    return { url: vs.url };
  } catch (err) {
    console.error("[walkup identity]", err);
    notifyOwner({
      title: "ID check isn't working",
      lines: [
        `A rider tried to rent bike #${bikeId} but Stripe Identity wouldn't start: ${err?.message || err}`,
        "Turn Identity on in the Stripe dashboard (Identity, Get started).",
      ],
      urgent: true,
    });
    return { status: 502, error: `The ID check isn't available right now. Please call or text ${PHONE} and we'll help you.` };
  }
}

// ---- Step 3: back from the ID check ---------------------------------------

function ageFrom(dob, now) {
  if (!dob?.year) return null;
  const today = new Date(now - 10 * HOUR_MS); // Hawaii date
  let age = today.getUTCFullYear() - dob.year;
  const had = today.getUTCMonth() + 1 > dob.month || (today.getUTCMonth() + 1 === dob.month && today.getUTCDate() >= dob.day);
  if (!had) age -= 1;
  return age;
}

// { status: "verified" | "pending" | "failed" | "underage" | "expired" | "unknown", ... }
export async function checkVerification(token, bikeId, now = Date.now()) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{16,40}$/.test(token)) return { status: "unknown" };
  const stripe = requireStripe();
  const found = await stripe.identity.verificationSessions.list({ client_reference_id: token, limit: 1 });
  const vs0 = found.data[0];
  if (!vs0 || vs0.metadata?.app !== APP_TAG || vs0.metadata?.bike_id !== String(bikeId)) return { status: "unknown" };

  if (vs0.status === "processing") return { status: "pending", vs: vs0 };
  if (vs0.status === "canceled") return { status: "failed", reason: "The ID check was cancelled." };
  if (vs0.status !== "verified") {
    return {
      status: vs0.last_error ? "failed" : "pending",
      reason: vs0.last_error?.reason || "The ID check isn't finished yet.",
      url: vs0.url,
      vs: vs0,
    };
  }
  if (now - vs0.created * 1000 > ID_CHECK_VALID_MINUTES * 60 * 1000) return { status: "expired" };

  const vs = await stripe.identity.verificationSessions.retrieve(vs0.id, { expand: ["verified_outputs"] });
  const out = vs.verified_outputs || {};
  const age = ageFrom(out.dob, now);
  if (age != null && age < RIDER_MIN_AGE) return { status: "underage" };
  const name = [out.first_name, out.last_name].filter(Boolean).join(" ");
  return { status: "verified", vs, name, rental: vs.metadata?.rental };
}

// ---- Step 4: pay -----------------------------------------------------------

async function createWalkupCheckout({ bike, quote, waiver, identity, origin, now }) {
  const stripe = requireStripe();
  const spot = getLocation(bike.spot);
  const ref = "OB-" + randomBytes(5).toString("hex").toUpperCase();
  const when = formatRange(quote.start, quote.end);
  const metadata = {
    app: APP_TAG,
    kind: "walkup",
    ref,
    bike_id: bike.id,
    rental: quote.rental,
    rental_label: quote.label,
    start: new Date(quote.start).toISOString(),
    end: new Date(quote.end).toISOString(),
    days: "1",
    bikes: "1",
    location: bike.spot,
    ...waiver,
    ...(identity ? { identity: identity.vs.id, id_name: String(identity.name || "").slice(0, 80) } : {}),
  };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    submit_type: "book",
    client_reference_id: ref,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: quote.price,
          product_data: {
            name: `E-bike #${bike.id} rental — ${quote.label}`,
            description: `${when} (Hawaii time) · ${spot?.name || bike.spot}`,
          },
        },
      },
    ],
    metadata,
    // Credit/debit cards only (checked again after the card is in), 3-D Secure
    // wherever the bank supports it, and the card kept on file so damage or a
    // lost bike can be charged later (the waiver says so).
    payment_method_types: ["card"],
    payment_method_options: { card: { request_three_d_secure: "any" } },
    customer_creation: "always",
    allow_promotion_codes: true,
    payment_intent_data: {
      // Authorize first. We look at the card, then capture, so a prepaid card
      // is turned away without ever being charged.
      capture_method: "manual",
      setup_future_usage: "off_session",
      metadata,
      description: `Oahu.BIKE ${ref}: bike #${bike.id}, ${quote.label}, ${when}`,
    },
    phone_number_collection: { enabled: true },
    custom_text: {
      submit: {
        message: "Credit or debit cards only (no prepaid or gift cards). You'll see the lockbox code as soon as the card goes through. Your card stays on file in case the bike is lost or damaged, as the rental agreement says.",
      },
    },
    expires_at: Math.floor(now / 1000) + (HOLD_MINUTES + 1) * 60,
    success_url: `${origin}/book/confirmed?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/bike/${bike.id}`,
  });
  return { url: session.url, session: session.id };
}

// Called when they come back from the ID check: re-verify, then start checkout.
export async function continueToPayment({ bikeId, token, origin }, now = Date.now()) {
  const check = await checkVerification(token, bikeId, now);
  if (check.status !== "verified") return { status: 409, error: "We couldn't confirm your ID check. Please start again.", check };

  const stripe = requireStripe();
  const vs = check.vs;
  // One ID check, one rental. If they backed out of checkout, give them the same open one.
  const used = vs.metadata?.used_session;
  if (used) {
    const prev = await stripe.checkout.sessions.retrieve(used);
    if (prev.status === "open" && prev.expires_at * 1000 > now) return { url: prev.url, session: prev.id };
    if (prev.status === "complete") return { status: 409, error: "That ID check was already used for a rental. Please start again." };
  }

  const bike = await getBike(bikeId);
  const state = bike ? bikeState(bike, now) : "off";
  if (!bike || state !== "parked") return { status: 409, error: unavailableReason(state) };
  if (await openHoldFor(bikeId, { exceptSession: used })) {
    return { status: 409, error: "Someone is paying for this bike right now. Please try again in a few minutes." };
  }
  const quote = walkupQuote(vs.metadata?.rental, now);
  if (quote.error) return { status: 400, error: quote.error };
  if (!(await fleetHasRoom(quote))) {
    return { status: 409, error: `A booking needs every bike soon, so this one can't go out for that long. Call or text ${PHONE}.` };
  }

  const waiver = Object.fromEntries(Object.entries(vs.metadata).filter(([k]) => k.startsWith("waiver_")));
  const made = await createWalkupCheckout({ bike, quote, waiver, identity: { vs, name: check.name }, origin, now });
  await stripe.identity.verificationSessions.update(vs.id, { metadata: { used_session: made.session } }).catch(() => {});
  return made;
}

// ---- Step 5: the card is in --------------------------------------------------

async function turnAway(b, why, now) {
  const stripe = requireStripe();
  await stripe.paymentIntents.update(b.paymentIntentId, { metadata: { booking_state: why } });
  if (b.status === "requested") {
    await stripe.paymentIntents.cancel(b.paymentIntentId, {}, { idempotencyKey: `${why}-${b.id}` });
    return { ...b, status: "released", state: why };
  }
  await stripe.refunds.create(
    { payment_intent: b.paymentIntentId, reason: "requested_by_customer", metadata: { app: APP_TAG, ref: b.ref, why } },
    { idempotencyKey: `${why}-${b.id}` }
  );
  return { ...b, status: "refunded", state: why, amountRefunded: b.amountTotal };
}

export const REJECT_MESSAGES = {
  card_rejected: `We only take credit or debit cards for these rentals (no prepaid or gift cards). Your card was not charged. Please try again with a regular credit or debit card, or call or text ${PHONE}.`,
  bike_taken: `Sorry, someone else got this bike a moment before you. Your card was not charged. Try another bike, or call or text ${PHONE}.`,
};

// Safe to call from the webhook, the confirmation page and the cron sweep at
// the same time: whoever finishes first does the work and the others see it done.
export async function finalizeWalkup(sessionId, { now = Date.now() } = {}) {
  const stripe = requireStripe();
  let b = await getBooking(sessionId);
  if (!b || !b.walkup || b.state) return b;
  if (b.status !== "requested" && b.status !== "confirmed") return b;

  if (!CARD_FUNDING_ALLOWED.includes(b.cardFunding)) {
    b = await turnAway(b, "card_rejected", now);
    await notifyOwner({
      title: `Turned away a ${b.cardFunding || "unknown"} card on bike #${b.bikeId}`,
      lines: [`${b.customer.name || "Someone"} tried to rent bike #${b.bikeId} with a ${b.cardFunding || "unknown"} card. Not charged.`, `Ref ${b.ref}`],
    });
    return b;
  }

  const claimed = await claimBike(b.bikeId, {
    ref: b.ref,
    session: b.id,
    start: b.start,
    end: b.end,
    who: b.customer.name || b.waiverName,
  });
  if (!claimed) {
    b = await turnAway(b, "bike_taken", now);
    await notifyOwner({
      title: `Two riders wanted bike #${b.bikeId}: second one released`,
      lines: [`${b.customer.name || "Someone"} paid for bike #${b.bikeId} just after another rider. Their card was released, not charged. Ref ${b.ref}`],
    });
    return b;
  }

  try {
    if (b.status === "requested") {
      await stripe.paymentIntents.capture(b.paymentIntentId, {}, { idempotencyKey: `capture-${b.id}` });
    }
  } catch (err) {
    // The money didn't move, so don't hold the bike.
    await returnBike(b.bikeId, now).catch(() => {});
    throw err;
  }

  const idName = (await stripe.checkout.sessions.retrieve(b.id)).metadata?.id_name || "";
  const match = idName ? namesMatch(b.customer.name, idName) : null;
  await stripe.paymentIntents.update(b.paymentIntentId, {
    metadata: { booking_state: "confirmed", ...(match === false ? { name_mismatch: "yes" } : {}) },
  });
  b = { ...b, status: "confirmed", state: "confirmed" };

  // Only the caller that actually claimed the bike announces it.
  if (claimed === "new") {
    const bike = await getBike(b.bikeId);
    await Promise.all([
      notifyOwner({
        title: `Bike #${b.bikeId} rented at ${spotName(bike)}`,
        lines: [
          `${b.customer.name || b.waiverName} · ${b.rentalLabel} · ${formatMoney(b.amountTotal)} · back by ${formatClock(b.end)}`,
          `${b.customer.phone || "no phone"} · ${b.customer.email || "no email"}`,
          idName ? `ID verified: ${idName}${match === false ? `. WARNING: the card says "${b.customer.name}", which doesn't match the ID.` : ""}` : "ID check was off.",
          `${b.cardBrand || "card"} ${b.cardFunding || ""} ····${b.cardLast4 || ""} · signed "${b.waiverName}" · ${b.ref}`,
        ],
        urgent: match === false,
      }),
      sendWalkupEmail(b, { combo: bike?.combo, spot: spotName(bike) }),
    ]);
  }
  return b;
}

// ---- Step 6: bringing it back ------------------------------------------------

// The rider taps "I returned it". The bike opens up again if it's still switched on today.
export async function returnWalkup(sessionId, now = Date.now()) {
  const b = await getBooking(sessionId);
  if (!b || !b.walkup) return { error: "We couldn't find that rental." };
  const bike = await getBike(b.bikeId);
  if (!bike || bike.rentalSession !== b.id) return { done: true, booking: b }; // already returned
  await returnBike(b.bikeId, now);
  const late = now > b.end + 10 * 60 * 1000;
  await notifyOwner({
    title: `Bike #${b.bikeId} is back at ${spotName(bike)}`,
    lines: [
      `${b.customer.name || b.waiverName} says it's locked up${late ? `, ${Math.round((now - b.end) / 60000)} min late` : ""}. Due back ${formatClock(b.end)}.`,
      "It's open for the next rider if it's still switched on today. Change the lockbox code if you like.",
    ],
    urgent: late,
  });
  return { done: true, booking: b };
}

// ---- Cron: keep walk-ups moving ---------------------------------------------

// Announces paid walk-ups the webhook missed and nags about bikes that are overdue.
export async function sweepWalkups({ now = Date.now() } = {}) {
  const done = { finalized: [], overdue: [] };
  for (const b of await listBookings()) {
    if (b.walkup && b.status === "requested" && !b.state) {
      await finalizeWalkup(b.id, { now });
      done.finalized.push(b.ref);
    }
  }
  const hawaiiHour = new Date(now - 10 * HOUR_MS).getUTCHours();
  for (const bike of await listBikes()) {
    if (!bike.rentalEnd || !bike.rentalRef || now - bike.rentalEnd < 15 * 60 * 1000) continue;
    if (hawaiiHour < 7 || hawaiiHour >= 21) continue;
    const last = bike.overdueAlertAt || 0;
    if (now - last < 60 * 60 * 1000) continue;
    await updateBikeFields(bike.id, { overdue_alert: String(now) });
    await notifyOwner({
      title: `Bike #${bike.id} is overdue`,
      lines: [
        `${bike.rentalWho || "Someone"} was due back ${formatDate(bike.rentalEnd)} at ${formatClock(bike.rentalEnd)}${bike.rentalRef === "manual" ? " (a rental you set up)" : ""}.`,
        `It was at ${spotName(bike)}. Call them, or mark it returned if it's back.`,
      ],
      urgent: true,
    });
    done.overdue.push(bike.id);
  }
  return done;
}
