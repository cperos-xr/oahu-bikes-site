// Server-only. The bike registry: one record per bike (1 to FLEET_SIZE).
//
// Like the bookings, the records live in Stripe, so there's nothing else to
// set up: each bike is a Product named "Bike #N" whose metadata holds its
// state. (Swap this file for Redis or a database later without touching
// anything else; every other module goes through these functions.)
//
//   spot, active_day, active_until   switched on for walk-up rentals? where, until when
//   combo                            lockbox code (never sent to the public API)
//   rental_ref ... rental_end        who has it right now (blank = nobody)
//   last_return                      when it last came back
//
// "Switched on" means active_day is today's Hawaii date, so it switches itself
// off at midnight with no cron job and can't be left on by accident.

import { BIKE_IDS, TURNAROUND_MINUTES, WALKUP_LAST_START, findSpot, getLocation } from "./config";
import { requireStripe } from "./stripe-client";
import { hawaiiDateStr, hawaiiToMs } from "./time";

const productId = (id) => `oahu-bike-${id}`;
const num = (v) => (v ? Number(v) || null : null);

function parse(product, id) {
  const m = product?.metadata || {};
  return {
    id: String(id),
    spot: m.spot || null,
    activeDay: m.active_day || null,
    activeUntil: m.active_until || null,
    combo: m.combo || "",
    rentalRef: m.rental_ref || null, // booking ref, or "manual"
    rentalSession: m.rental_session || null,
    rentalNonce: m.rental_nonce || null,
    rentalStart: num(m.rental_start),
    rentalEnd: num(m.rental_end),
    rentalWho: m.rental_who || "",
    rentalNote: m.rental_note || "",
    lastReturn: num(m.last_return),
    overdueAlertAt: num(m.overdue_alert),
    updatedAt: num(m.updated_at),
  };
}

// What a bike is doing right now:
//   "out"      someone has it (renter or a rental you set by hand)
//   "parked"   switched on for today and free, so the public page takes bookings
//   "closed"   switched on today but past its last start time
//   "off"      not switched on today
export function bikeState(bike, now = Date.now()) {
  if (bike.rentalRef) return "out";
  if (bike.activeDay !== hawaiiDateStr(now)) return "off";
  const last = hawaiiToMs(bike.activeDay, bike.activeUntil || WALKUP_LAST_START);
  return last != null && now > last ? "closed" : "parked";
}

export const isOverdue = (bike, now = Date.now()) => Boolean(bike.rentalRef && bike.rentalEnd && bike.rentalEnd < now);

export function spotName(bike) {
  return getLocation(bike.spot)?.name || bike.spot || "(no spot set)";
}

// All bikes, creating any missing record on first sight.
export async function listBikes() {
  const stripe = requireStripe();
  const found = new Map();
  const page = await stripe.products.list({ ids: BIKE_IDS.map(productId), limit: 100 });
  for (const p of page.data) found.set(p.id, p);
  for (const id of BIKE_IDS) {
    if (found.has(productId(id))) continue;
    try {
      found.set(
        productId(id),
        await stripe.products.create({
          id: productId(id),
          name: `Bike #${id}`,
          description: "Internal record for the oahu.bike QR rental page. Please don't delete.",
          metadata: {},
        })
      );
    } catch (err) {
      // Two requests created it at once: read the winner.
      found.set(productId(id), await stripe.products.retrieve(productId(id)));
    }
  }
  return BIKE_IDS.map((id) => parse(found.get(productId(id)), id));
}

export async function getBike(id) {
  if (!BIKE_IDS.includes(String(id))) return null;
  const stripe = requireStripe();
  try {
    return parse(await stripe.products.retrieve(productId(id)), id);
  } catch (err) {
    if (err?.code === "resource_missing" || err?.statusCode === 404) {
      return (await listBikes()).find((b) => b.id === String(id)) || null;
    }
    throw err;
  }
}

// Empty strings clear a key in Stripe.
export async function updateBikeFields(id, fields) {
  return patch(id, fields);
}

async function patch(id, fields) {
  const stripe = requireStripe();
  const metadata = { updated_at: String(Date.now()) };
  for (const [k, v] of Object.entries(fields)) metadata[k] = v == null ? "" : String(v);
  return parse(await stripe.products.update(productId(id), { metadata }), id);
}

const COMBO_RE = /^[A-Za-z0-9]{3,8}$/;
export function cleanCombo(value) {
  const c = String(value ?? "").trim();
  return COMBO_RE.test(c) ? c : null;
}

function cleanTime(value) {
  const t = String(value || "").trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null;
}

// Switch a bike on for today at a spot. The combo is whatever you just set on
// that bike's lockbox (leave it out to keep the one on file).
export async function activateBike(id, { spot, until, combo } = {}, now = Date.now()) {
  const bike = await getBike(id);
  if (!bike) return { error: `There's no bike #${id}.` };
  if (bike.rentalRef) return { error: `Bike #${id} is rented out right now. Mark it returned first.` };
  const place = findSpot(spot) || findSpot(bike.spot);
  if (!place) return { error: "Which spot is it at? (McCully, Magic Island, Kaimana or San Souci)" };
  const code = combo == null || combo === "" ? bike.combo : cleanCombo(combo);
  if (!code) return { error: "Set the lockbox code (3 to 8 letters or numbers) so renters can open it." };
  const lastStart = until == null || until === "" ? WALKUP_LAST_START : cleanTime(until);
  if (!lastStart) return { error: 'Last start time should look like "17:00".' };
  return {
    bike: await patch(id, { spot: place.id, active_day: hawaiiDateStr(now), active_until: lastStart, combo: code }),
  };
}

export async function deactivateBike(id) {
  const bike = await getBike(id);
  if (!bike) return { error: `There's no bike #${id}.` };
  return { bike: await patch(id, { active_day: "", active_until: "" }) };
}

export async function moveBike(id, spot) {
  const place = findSpot(spot);
  if (!place) return { error: "I don't know that spot. (McCully, Magic Island, Kaimana or San Souci)" };
  if (!(await getBike(id))) return { error: `There's no bike #${id}.` };
  return { bike: await patch(id, { spot: place.id }) };
}

export async function setCombo(id, combo) {
  const code = cleanCombo(combo);
  if (!code) return { error: "A lockbox code is 3 to 8 letters or numbers." };
  if (!(await getBike(id))) return { error: `There's no bike #${id}.` };
  return { bike: await patch(id, { combo: code }) };
}

// A rental you arranged yourself (a friend, a multi-day by text...). `end` is
// epoch ms. It also takes the bike out of the delivered fleet for online booking.
export async function rentOut(id, { end, who = "", note = "" }, now = Date.now()) {
  const bike = await getBike(id);
  if (!bike) return { error: `There's no bike #${id}.` };
  if (bike.rentalRef) return { error: `Bike #${id} is already rented out.` };
  if (!Number.isFinite(end) || end <= now) return { error: "Say how long it's rented for." };
  return {
    bike: await patch(id, {
      active_day: "", // a rented bike isn't open for walk-ups
      rental_ref: "manual",
      rental_session: "",
      rental_start: now,
      rental_end: end,
      rental_who: String(who).slice(0, 80),
      rental_note: String(note).slice(0, 200),
    }),
  };
}

// A paid walk-up rental claims the bike. Returns "new" if this call took it,
// "same" if an earlier call for the same rental already had, false if someone got there first.
export async function claimBike(id, { ref, session, start, end, who }) {
  const before = await getBike(id);
  if (!before) return false;
  if (before.rentalRef && before.rentalSession !== session) return false;
  if (before.rentalSession === session) return "same";
  const nonce = Math.random().toString(36).slice(2, 10);
  await patch(id, {
    rental_nonce: nonce,
    rental_ref: ref,
    rental_session: session,
    rental_start: start,
    rental_end: end,
    rental_who: String(who || "").slice(0, 80),
    rental_note: "",
    overdue_alert: "",
  });
  // Two paid checkouts racing for the last bike (or the webhook and the
  // confirmation page finishing the same rental): re-read and let the later
  // write stand. Only the caller whose own write stuck announces the rental.
  const after = await getBike(id);
  if (after.rentalSession !== session) return false;
  return after.rentalNonce === nonce ? "new" : "same";
}

// The bike is back (the renter tapped "returned", or you said so). It stays
// switched on if it's still today; switch it off to keep it out of walk-ups.
export async function returnBike(id, now = Date.now()) {
  const bike = await getBike(id);
  if (!bike) return { error: `There's no bike #${id}.` };
  if (!bike.rentalRef) return { bike, was: null };
  const was = { ...bike };
  return {
    was,
    bike: await patch(id, {
      rental_ref: "",
      rental_session: "",
      rental_nonce: "",
      rental_start: "",
      rental_end: "",
      rental_who: "",
      rental_note: "",
      overdue_alert: "",
      last_return: now,
    }),
  };
}

// Fleet occupancy for rentals you set by hand (walk-up rentals are already
// bookings). Same shape availability.js uses.
export function manualRentalIntervals(bikes) {
  return bikes
    .filter((b) => b.rentalRef === "manual" && b.rentalStart && b.rentalEnd)
    .map((b) => ({ start: b.rentalStart, end: b.rentalEnd + TURNAROUND_MINUTES * 60 * 1000, bikes: 1, pool: "fleet" }));
}

// What the public page and API may say about a bike: never the combo or the renter.
export function publicBike(bike, now = Date.now()) {
  const state = bikeState(bike, now);
  return {
    id: bike.id,
    state,
    spot: bike.spot,
    spotName: spotName(bike),
    availableUntil: state === "parked" ? bike.activeUntil || WALKUP_LAST_START : null,
    backAt: state === "out" ? bike.rentalEnd : null,
  };
}
