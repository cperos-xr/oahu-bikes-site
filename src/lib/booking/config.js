// Booking configuration — the one file to edit for prices, fleet size,
// pickup spots, hours, and blackout dates. Shared by the browser widget and
// the server, so never put secrets here.

export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "info@oahu.bike";

// Call or text. Shown on every booking page and in every customer email.
export const PHONE = "(808) 427-4040";
export const PHONE_TEL = "+18084274040";

// Total bikes that can be out at the same time, including any kept at a
// hotel (see `onSite` on LOCATIONS below).
export const FLEET_SIZE = 6;

// Prices are in cents, per bike.
export const RENTALS = {
  "half-day": {
    id: "half-day",
    label: "Half-Day",
    blurb: "4 hours of riding",
    hours: 4,
    pricePerBike: 3500,
    priceUnit: "/ bike",
  },
  "full-day": {
    id: "full-day",
    label: "24-Hour",
    blurb: "24 hours from pickup",
    hours: 24,
    pricePerBike: 7500,
    priceUnit: "/ bike",
  },
  "multi-day": {
    id: "multi-day",
    label: "Multi-Day",
    blurb: "2+ days, best value",
    pricePerBikePerDay: 5000,
    priceUnit: "/ bike / day",
    minDays: 2,
    maxDays: 14,
  },
};

export const RENTAL_ORDER = ["half-day", "full-day", "multi-day"];

// Pickup start times offered each day (24h "HH:MM", Hawaii time).
export const PICKUP_TIMES = [
  "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00",
];

// How far ahead a booking must start, in calendar days (Hawaii time): 1 means
// book by the day before, so tomorrow morning is fine. That gives you the
// evening to call the customer, charge the batteries, and get the bikes down
// to the pickup spot. Same-day is by phone only.
export const MIN_LEAD_DAYS = 1;
// How far into the future customers can book.
export const MAX_ADVANCE_DAYS = 180;

// Hotels that keep bikes on site (a location with `onSite`): the hotel keeps
// the batteries charged and hands out the key at the desk or valet, so there's
// no notice needed, the card is charged at checkout, and the guest just picks
// up the key. Pickups run every 15 minutes during these hours.
export const ON_SITE_PICKUP_TIMES = Array.from({ length: 49 }, (_, i) => {
  const minutes = 7 * 60 + i * 15; // 7:00 AM to 7:00 PM
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});
// A guest standing at the desk can book the slot that started up to this many
// minutes ago, so "right now" is always bookable.
export const ON_SITE_LATE_START_MINUTES = 10;
// Gap kept after every rental for charging / moving bikes.
export const TURNAROUND_MINUTES = 60;
// How long an unpaid checkout holds its bikes (Stripe's minimum is 30).
export const HOLD_MINUTES = 30;

// Online bookings are requests. Checkout only authorizes the card; the
// customer is charged when you confirm in /admin after talking to them, and
// declining releases the hold (no charge, no refund, no Stripe fee).
// New requests start polite and get louder until you tap an alert:
//   0 min      polite banner (sound or vibration, follows silent mode)
//   +5 min     a second polite banner
//   +10 min    critical alarm (rings through silent and Do Not Disturb),
//              repeated every ALARM_EVERY_MINUTES until you tap an alert
// Day or night: a booking is worth waking up for. Tapping any alert stops the
// alarm; after that you get a polite reminder every ACKED_REMIND_MINUTES
// during REMIND_HOURS until you confirm or decline.
export const POLITE_REPEAT_MINUTES = 5;
export const ALARM_AFTER_MINUTES = 5; // after the second polite banner
export const ALARM_EVERY_MINUTES = 10;
export const ACKED_REMIND_MINUTES = 60;
// Hawaii-time hours (24h clock) for the polite reminders once you've seen it.
export const REMIND_HOURS = { from: 7, to: 21 };

// Public pickup spots are always offered. Partner spots only show up when
// booking from that partner's page (e.g. /hotels/surfjack).
// `onSite: N` = the hotel keeps N bikes there, charged, with the key at the
// desk or valet. Those N bikes are booked only at that hotel and come out of
// FLEET_SIZE for the public spots. Leave it off for a hotel we deliver to.
export const LOCATIONS = [
  { id: "mccully", name: "McCully Recreation Center", address: "831 Pumehana St, Honolulu, HI 96826" },
  { id: "magic-island", name: "Magic Island", address: "Ala Moana Blvd Park, Honolulu, HI 96814" },
  { id: "kaimana", name: "Hau Tree / Kaimana Beach", address: "2777 Kalākaua Ave, Honolulu, HI 96815" },
  { id: "san-souci", name: "San Souci", address: "Kalākaua Ave & Monsarrat Ave, Honolulu, HI 96815" },
  // No hotel partners yet (owner, 2026-12-07). When one signs, add it here, e.g.
  // { id: "surfjack", name: "Surfjack Hotel & Swim Club", address: "412 Lewers St, Honolulu, HI 96815", partner: true, onSite: 2 },
  // and its page at /hotels/<id> starts offering its own pickup spot.
];

// ---------------------------------------------------------------------------
// Parked bikes ("walk-up" rentals). On days you leave a bike at a park with a
// lockbox, you switch it on for the day (admin, or tell Hermes). Anyone who
// scans its QR code (/bike/<number>) can rent it right now: they sign the
// waiver, verify a photo ID, pay by credit or debit card, and only then see the
// lockbox code. The switch resets every night, so a bike is never left on by
// accident.
// ---------------------------------------------------------------------------

// Walk-up rental lengths (keys of RENTALS). Multi-day is by phone or online booking.
export const WALKUP_RENTALS = ["half-day", "full-day"];

// Card types accepted for walk-up rentals. Stripe reports "credit", "debit",
// "prepaid" or "unknown". Prepaid and gift cards are the ones people disappear
// behind, so those (and unknown) are refused. Debit is fine: it's tied to a
// real bank account in the rider's name.
export const CARD_FUNDING_ALLOWED = ["credit", "debit"];

// Photo ID check (Stripe Identity: ID document plus a selfie match). Leave on:
// the lockbox code is only shown after it passes.
export const REQUIRE_ID_CHECK = true;
export const RIDER_MIN_AGE = 18;
// A passed ID check is good for this long, enough to get through checkout.
export const ID_CHECK_VALID_MINUTES = 45;

// Default "last start" for a parked bike, Hawaii time. After this, the bike
// can't be started (you're on your way to pick it up). A rental started
// before then can run past it. Override per bike when you switch it on.
export const WALKUP_LAST_START = "17:00";

// Days when fewer (or no) bikes can be booked — maintenance, holidays,
// a private rental you arranged by text, etc. Dates are inclusive, Hawaii
// time. `bikes` defaults to the whole fleet.
//   { start: "2026-12-24", end: "2026-12-25", bikes: 6, note: "Christmas" },
export const BLACKOUTS = [];

// Shown next to the "I agree" checkbox. Review and adjust to your policies.
export const RENTAL_TERMS = [
  `Online bookings are requests: your card is authorized, not charged, until we call or text you from ${PHONE} to confirm. If we can't confirm, the hold is released and you pay nothing.`,
  `Book by the day before. For same-day rentals, call or text ${PHONE}.`,
  "At a hotel that keeps bikes on site, you can book for right now: you're charged when you book, and you pick up the key at the front desk or valet.",
  `Free cancellation up to 24 hours before pickup. Call, text or email us and we'll refund you in full.`,
  "Riders must be 18 or older. Helmets are provided; please wear them.",
  "Always lock the bike with the included U-lock. You're responsible for the bike while it's with you.",
  "Please return on time to the same spot. Late returns may be charged for the extra time.",
  "If anything goes wrong on our end, we'll refund you in full.",
];

// The partner's own spot comes first on its page.
export function locationsFor(partner) {
  const own = LOCATIONS.filter((l) => l.partner && l.id === partner);
  return [...own, ...LOCATIONS.filter((l) => !l.partner)];
}

export function getLocation(id) {
  return LOCATIONS.find((l) => l.id === id);
}

// How many bikes a hotel keeps on site (0 = none; we deliver there).
export function onSiteBikes(location) {
  const n = Number(location?.onSite);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

// Which bikes a booking at this spot uses: the hotel's own on-site bikes, or
// the delivered fleet ("fleet") shared by every other spot.
export function poolFor(locationId) {
  const loc = getLocation(locationId);
  return onSiteBikes(loc) ? loc.id : "fleet";
}

export function poolSize(pool) {
  if (pool !== "fleet") return onSiteBikes(getLocation(pool));
  const kept = LOCATIONS.reduce((sum, l) => sum + onSiteBikes(l), 0);
  return Math.max(0, FLEET_SIZE - kept);
}

export function pickupTimesFor(location) {
  return onSiteBikes(location) ? ON_SITE_PICKUP_TIMES : PICKUP_TIMES;
}

// The "how it works" steps on a hotel's page.
export function hotelSteps(onSite) {
  if (onSite) {
    return [
      { step: 1, title: "Book Online", desc: "Scan the QR code at the desk or book here. Pick any time, even right now, and pay online" },
      { step: 2, title: "Get Your Key", desc: "Show your booking number at the front desk or valet and they'll hand you the key" },
      { step: 3, title: "Grab Your Bike", desc: "The bikes are charged and ready, with a helmet and U-lock" },
      { step: 4, title: "Ride", desc: "Explore at your own pace. Lock the bike with the U-lock whenever you stop" },
      { step: 5, title: "Return", desc: "Bring the bike back to the hotel and return the key to the desk" },
    ];
  }
  return [
    { step: 1, title: "Request Online", desc: "Request your bike by the day before. We call or text to confirm before you're charged" },
    { step: 2, title: "Get Your Code", desc: "Receive lockbox code via text 1 hour before pickup" },
    { step: 3, title: "Locate the Bikes", desc: "Find the bike rack at the specified hotel location" },
    { step: 4, title: "Unlock & Go", desc: "Use your code to open lockbox, grab key, helmet & U-lock" },
    { step: 5, title: "Secure Return", desc: "Lock bike back in designated spot, return key to lockbox" },
  ];
}

// Bike numbers on the QR stickers: 1 to FLEET_SIZE.
export const BIKE_IDS = Array.from({ length: FLEET_SIZE }, (_, i) => String(i + 1));

// Where a parked bike can be left: the public spots (not a hotel's own).
export function parkingSpots() {
  return LOCATIONS.filter((l) => !l.partner);
}

// "magic", "Magic Island" or "magic-island" -> the spot, or null.
export function findSpot(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;
  const spots = parkingSpots();
  return (
    spots.find((l) => l.id === t || l.name.toLowerCase() === t) ||
    spots.find((l) => l.id.includes(t) || l.name.toLowerCase().includes(t)) ||
    null
  );
}

// ---------------------------------------------------------------------------
// Monthly rental (an unlisted page at /monthly that you send to one person).
// A Stripe subscription: billed now and then every month until cancelled.
// ---------------------------------------------------------------------------
// Tag for the webhook. Deliberately not the booking APP_TAG, so the booking
// code never mistakes a monthly rental for a regular booking.
export const MONTHLY_TAG = "oahu-bike-monthly";
export const MONTHLY_PRICE_CENTS = 50000; // per bike, per month
export const MONTHLY_MAX_BIKES = 2;
export const MONTHLY_MAX_MONTHS = 3;
export const MONTHLY_EXTEND_PER_DAY_CENTS = 2000; // extension arranged before the end date
export const MONTHLY_LATE_PER_DAY_CENTS = 5000; // kept past the end date without telling us
export const MONTHLY_TERMS = [
  "A fixed term, paid once up front: $500 per bike for each month. Nothing renews and you don't need to cancel.",
  `Want it longer? Call or text ${PHONE} before your end date and extend at the same rate, $500 per bike for another month, or $20 per day for a shorter extension.`,
  "Keeping the bike past your end date without telling us is billed at $50 per day to the card you pay with.",
  "If the bike is 72 hours past your end date and we haven't heard from you, we'll treat it as stolen, report it to the police, and charge the card $1,800 for its replacement.",
  "By paying, you let us charge that card for late days, and for repairs or replacement if the bike is damaged, lost or not returned.",
  "Helmet and U-lock are included. Always lock the bike when you leave it.",
  "Riders must be 18 or older, show photo ID at pickup, and sign the rental agreement. You're responsible for the bike while it's with you.",
  `We'll call or text ${PHONE} to set up pickup. If we can't provide your bike, we'll refund you in full.`,
];
