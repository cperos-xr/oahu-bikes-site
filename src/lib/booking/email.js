// Server-only. Optional booking emails through Resend (https://resend.com).
// Without RESEND_API_KEY + BOOKING_EMAIL_FROM this quietly does nothing, and
// Stripe's own receipt / payment notification emails still go out.

import { CONTACT_EMAIL, PHONE, RENTAL_TERMS } from "./config";
import { formatClock, formatDate, formatMoney, formatRange } from "./time";
import { adminOrigin } from "./cf-access";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.BOOKING_EMAIL_FROM);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function send({ to, subject, lines, idempotencyKey }) {
  if (!to) return;
  const text = lines.join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">${lines
    .map((l) => (l ? escapeHtml(l) : "&nbsp;"))
    .join("<br>")}</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // The webhook and confirmation page can both finalize a booking; this
      // keeps a customer from getting the same email twice.
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from: process.env.BOOKING_EMAIL_FROM, to: [to], reply_to: CONTACT_EMAIL, subject, text, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

function detailLines(b) {
  return [
    `Booking: ${b.ref}`,
    `Rental: ${b.bikes} × ${b.rentalLabel} e-bike${b.bikes === 1 ? "" : "s"}`,
    `Pickup: ${formatDate(b.start)} at ${formatClock(b.start)} (Hawaii time)`,
    `Return: ${formatDate(b.end)} at ${formatClock(b.end)}`,
    `Where: ${b.locationName}${b.locationAddress ? ` — ${b.locationAddress}` : ""}`,
    `Total: ${formatMoney(b.amountTotal)}`,
  ];
}

function customerEmail(kind, b) {
  const hi = `Aloha${b.customer.name ? ` ${b.customer.name.split(" ")[0]}` : ""},`;
  if (kind === "requested") {
    return {
      subject: `Got your e-bike request for ${formatDate(b.start)}: we'll call to confirm`,
      lines: [
        hi, "", "Mahalo for choosing Oahu.BIKE! We've got your booking request:", "",
        ...detailLines(b), "",
        "What happens now:",
        `• We'll call or text you from ${PHONE} to confirm${b.customer.phone ? ` (at ${b.customer.phone})` : ""}.`,
        `• Your card is only authorized for ${formatMoney(b.amountTotal)}, not charged. You're charged when we confirm.`,
        "• If we can't make that time work, we release the hold and you pay nothing.",
        `• Want to confirm sooner? Call or text ${PHONE} with booking number ${b.ref}.`, "",
        "Rental terms:", ...RENTAL_TERMS.map((t) => `• ${t}`), "",
        "Talk soon!", "Oahu.BIKE",
      ],
    };
  }
  if (kind === "confirmed") {
    return {
      subject: `You're booked! E-bike pickup ${formatDate(b.start)}`,
      lines: [
        hi, "", "Your Oahu.BIKE rental is confirmed and your card has been charged. Here are your details:", "",
        ...detailLines(b), "",
        "What's next:",
        ...(b.onSite
          ? [
              `• Go to the ${b.locationName} front desk or valet and show booking number ${b.ref}. They'll hand you the key.`,
              "• The bikes are charged and ready, with a helmet and U-lock.",
              "• When you're done, bring the bike back to the hotel and return the key to the desk.",
            ]
          : [
              `• Before pickup we'll text your lockbox code and the exact pickup pin${b.customer.phone ? ` to ${b.customer.phone}` : ""}.`,
              "• Your key, helmet and U-lock are in the lockbox.",
            ]),
        `• Need to change or cancel? Call or text ${PHONE}, or reply to this email.`, "",
        "Rental terms:", ...RENTAL_TERMS.map((t) => `• ${t}`), "",
        "See you soon!", "Oahu.BIKE",
      ],
    };
  }
  if (kind === "declined" || kind === "expired") {
    return {
      subject: `We couldn't confirm your e-bike request for ${formatDate(b.start)}`,
      lines: [
        hi, "",
        `We're sorry, we weren't able to confirm your request for ${formatRange(b.start, b.end)}.`,
        `The hold on your card has been released and you were not charged. Some banks take a few days to drop the pending ${formatMoney(b.amountTotal)} from your statement.`, "",
        `We'd love to find another time. Call or text ${PHONE}, or reply to this email.`, "",
        "Oahu.BIKE",
      ],
    };
  }
  if (kind === "overbooked") {
    return {
      subject: "Those e-bikes were just taken: your card was not charged",
      lines: [
        hi, "",
        `We're so sorry. Someone booked the last bikes for ${formatRange(b.start, b.end)} moments before your request came in.`,
        b.amountRefunded > 0
          ? `We've refunded the full ${formatMoney(b.amountTotal)}. It should appear on your statement within 5–10 business days.`
          : "We've released the hold on your card, so you were not charged.", "",
        `Call or text ${PHONE}, or reply to this email, and we'll gladly help you find another time.`, "",
        "Oahu.BIKE",
      ],
    };
  }
  return {
    subject: `Your e-bike booking ${b.ref} is cancelled`,
    lines: [
      hi, "",
      `Your booking for ${formatRange(b.start, b.end)} has been cancelled and ${formatMoney(b.amountTotal)} refunded.`,
      "It should appear on your statement within 5–10 business days.", "",
      `Questions? Call or text ${PHONE}, or reply to this email.`, "",
      "Oahu.BIKE",
    ],
  };
}

function ownerEmail(kind, b, origin) {
  const heading = {
    requested: `NEW REQUEST ${b.ref}: call ${b.customer.name || "them"} to confirm (${formatMoney(b.amountTotal)})`,
    confirmed: `Confirmed and charged ${b.ref}: ${formatMoney(b.amountTotal)}`,
    declined: `Declined ${b.ref}: card hold released`,
    expired: `Card hold expired on ${b.ref} (never confirmed)`,
    overbooked: `Auto-released ${b.ref} (overlapping booking)`,
    cancelled: `Cancelled ${b.ref}: refunded ${formatMoney(b.amountTotal)}`,
  }[kind];
  return {
    subject: `${heading} · ${formatDate(b.start)}`,
    lines: [
      heading, "",
      ...detailLines(b), "",
      `Customer: ${b.customer.name || "(no name)"}`,
      `Phone: ${b.customer.phone || "—"}`,
      `Email: ${b.customer.email || "—"}`,
      ...(b.notes ? [`Staying at: ${b.notes}`] : []),
      ...(b.partner ? [`Booked via partner page: ${b.partner}`] : []),
      ...(kind === "requested"
        ? ["", "They are NOT charged yet. Call or text them, then Confirm & charge (or Decline) in /admin."]
        : []),
      ...(origin ? ["", `All bookings: ${adminOrigin() || origin}/admin`] : []),
    ],
  };
}

function settle(results) {
  // Email trouble must never break a booking, so log and move on.
  for (const result of results) {
    if (result.status === "rejected") console.error("[booking email]", result.reason);
  }
}

export async function sendCustomerEmail(kind, booking) {
  if (!emailConfigured()) return;
  settle(await Promise.allSettled([
    send({ to: booking.customer.email, idempotencyKey: `${kind}-customer-${booking.id}`, ...customerEmail(kind, booking) }),
  ]));
}

export async function sendOwnerEmail(kind, booking, { origin } = {}) {
  if (!emailConfigured()) return;
  const owner = process.env.BOOKING_NOTIFY_EMAIL || CONTACT_EMAIL;
  settle(await Promise.allSettled([
    send({ to: owner, idempotencyKey: `${kind}-owner-${booking.id}`, ...ownerEmail(kind, booking, origin) }),
  ]));
}

// The lockbox code goes out by email too, in case they close the page. (It's
// also on the confirmation page, which is what most riders will use.)
export async function sendWalkupEmail(booking, { combo, spot }) {
  if (!emailConfigured() || !booking.customer.email) return;
  const hi = `Aloha${booking.customer.name ? ` ${booking.customer.name.split(" ")[0]}` : ""},`;
  settle(await Promise.allSettled([
    send({
      to: booking.customer.email,
      idempotencyKey: `walkup-customer-${booking.id}`,
      subject: `Your e-bike is ready: bike #${booking.bikeId}, lockbox code ${combo}`,
      lines: [
        hi, "", `Mahalo! Bike #${booking.bikeId} is yours until ${formatClock(booking.end)}.`, "",
        `Lockbox code: ${combo}`,
        `Where: ${spot}`,
        `Return by: ${formatDate(booking.end)} at ${formatClock(booking.end)}`,
        `Paid: ${formatMoney(booking.amountTotal)}`,
        `Booking: ${booking.ref}`, "",
        "• The key, helmet and U-lock are in the lockbox. Wear the helmet and lock the bike every time you stop.",
        "• When you're done, lock the bike back up in the same spot, put the key in the lockbox, and tap \"I returned the bike\" on your confirmation page.",
        `• Any problem: call or text ${PHONE}.`, "",
        "Rental terms:", ...RENTAL_TERMS.map((t) => `• ${t}`), "",
        "Oahu.BIKE",
      ],
    }),
  ]));
}
