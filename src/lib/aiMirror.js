// Plain-text copies of the site for AI agents (Claude, ChatGPT, Codex,
// Perplexity) that read /llms.txt and /index.md instead of parsing the page.
// Built from the booking config, so prices, pickup spots and the notice rule
// can never drift from what the booking page actually offers.

import {
  CONTACT_EMAIL,
  FLEET_SIZE,
  LOCATIONS,
  MIN_LEAD_HOURS,
  PHONE,
  RENTALS,
  RENTAL_ORDER,
  RENTAL_TERMS,
  onSiteBikes,
} from "./booking/config";
import { formatMoney } from "./booking/time";

export const SITE = "https://www.oahu.bike";

const HOTEL_PAGES = { surfjack: "/hotels/surfjack", whitesands: "/hotels/whitesands", monarch: "/hotels/monarch" };

export const SUMMARY = `Oahu.BIKE rents foldable RadExpand 5 e-bikes in Honolulu, around Waikīkī, Ala Moana and Diamond Head. A helmet and U-lock come with every bike, and pickup is contactless: you get a lockbox code by text, grab the key, helmet and lock, and ride. Book online at least ${MIN_LEAD_HOURS} hours ahead; we call or text from ${PHONE} to confirm, and your card is only charged once we do.`;

function priceLine(r) {
  if (r.pricePerBikePerDay) {
    return `- **${r.label}**: ${formatMoney(r.pricePerBikePerDay)} per bike per day, ${r.minDays} to ${r.maxDays} days (${r.blurb})`;
  }
  return `- **${r.label}**: ${formatMoney(r.pricePerBike)} per bike (${r.blurb})`;
}

export const MARKDOWN_HEADERS = {
  "Content-Type": "text/markdown; charset=utf-8",
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

export const TEXT_HEADERS = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

export function llmsTxt() {
  const hotels = LOCATIONS.filter((l) => l.partner);
  return [
    "# Oahu.BIKE",
    `> ${SUMMARY}`,
    `A markdown copy of the whole site, with prices, pickup spots, how booking works and the rental terms, is at ${SITE}/index.md. Everything in one file: ${SITE}/llms-full.txt`,
    [
      "## Book",
      "",
      `- [Book an e-bike](${SITE}/book): choose a rental, date, time, number of bikes and pickup spot. Bookings need ${MIN_LEAD_HOURS} hours' notice; for anything sooner, call or text ${PHONE}.`,
      `- [Site details in markdown](${SITE}/index.md): rentals and prices, pickup spots, how booking works, rental terms`,
    ].join("\n"),
    hotels.length > 0 &&
      [
        "## Partner hotels",
        "",
        ...hotels.map(
          (h) =>
            `- [${h.name}](${SITE}${HOTEL_PAGES[h.id] || `/hotels/${h.id}`}): bikes kept on-site at ${h.address}` +
            (onSiteBikes(h) ? "; no notice needed, book for right now and get the key at the front desk or valet" : "")
        ),
      ].join("\n"),
    ["## Contact", "", `- Phone (call or text): ${PHONE}`, `- Email: ${CONTACT_EMAIL}`].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n") + "\n";
}

export function indexMd() {
  const publicSpots = LOCATIONS.filter((l) => !l.partner);
  const hotels = LOCATIONS.filter((l) => l.partner);
  return [
    "# Oahu.BIKE: e-bike rentals in Honolulu",
    `> ${SUMMARY}`,
    `Source: ${SITE}/`,
    ["## Rentals and prices", "", ...RENTAL_ORDER.map((id) => priceLine(RENTALS[id])), "", `Every rental includes a helmet and a U-lock. The fleet is ${FLEET_SIZE} bikes, so groups should book early.`].join("\n"),
    [
      "## How booking works",
      "",
      `1. Pick a rental, date, pickup time (8 AM to 4 PM, Hawaii time), number of bikes and pickup spot at ${SITE}/book. Bookings need at least ${MIN_LEAD_HOURS} hours' notice so the batteries can be charged and the bikes brought to your spot.`,
      "2. Check out with Stripe (card, Apple Pay or Google Pay). Your card is authorized, not charged.",
      `3. We call or text you from ${PHONE} to confirm. You're charged only when we confirm; if we can't make your time work, the hold is released and you pay nothing.`,
      "4. Before pickup we text your lockbox code and the exact pickup pin. The key, helmet and U-lock are in the lockbox.",
      "5. Return the bike to the same spot, lock it in the rack, and put the key back in the lockbox.",
      "",
      `Need bikes sooner than ${MIN_LEAD_HOURS} hours from now? Call or text ${PHONE} and we'll see what we can do.`,
    ].join("\n"),
    ["## Pickup spots", "", ...publicSpots.map((l) => `- ${l.name}, ${l.address}`), "", "The exact pin is texted with your lockbox code."].join("\n"),
    hotels.length > 0 &&
      [
        "## Partner hotels",
        "",
        "Guests of these hotels can pick up and return at the hotel. Book from the hotel's page to see its pickup spot.",
        "",
        ...hotels.map(
          (h) =>
            `- [${h.name}](${SITE}${HOTEL_PAGES[h.id] || `/hotels/${h.id}`}), ${h.address}` +
            (onSiteBikes(h) ? " (bikes kept charged on site: book for right now, pay online, get the key at the desk)" : "")
        ),
      ].join("\n"),
    [
      "## For hotels",
      "",
      `Hotels can keep a few bikes on site for guests to rent, charged and ready at the front desk or valet, and get a share of each booking. Email ${CONTACT_EMAIL} or call ${PHONE}.`,
    ].join("\n"),
    ["## Rental terms", "", ...RENTAL_TERMS.map((t) => `- ${t}`)].join("\n"),
    ["## Contact", "", `- Phone (call or text): ${PHONE}`, `- Email: ${CONTACT_EMAIL}`, `- Book: ${SITE}/book`].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n") + "\n";
}
