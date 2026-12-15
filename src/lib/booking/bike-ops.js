// Server-only. Everything the owner can do to the bikes, in one place so the
// /admin page and Hermes (through /api/ops) behave identically:
//
//   activate  put bikes out at a spot for today (and set today's lockbox code)
//   deactivate  take them off the public page
//   move      change a bike's spot
//   code      set a bike's lockbox code
//   rent      mark a bike rented to someone for N days (a private rental)
//   return    the bike is back
//
// Plus the day's summary and the morning / evening checklists.

import { BIKE_IDS, FLEET_SIZE } from "./config";
import {
  activateBike,
  bikeState,
  deactivateBike,
  isOverdue,
  listBikes,
  moveBike,
  rentOut,
  returnBike,
  setCombo,
  spotName,
} from "./bike-store";
import { listBookings } from "./stripe-bookings";
import { addDays, formatClock, formatMoney, formatShortDate, hawaiiDateStr, hawaiiToMs } from "./time";

const DAY_MS = 24 * 60 * 60 * 1000;

// "1", 1, "1,3", "1 3", [1, "3"], "all" -> ["1", "3"]
export function parseBikeIds(input) {
  if (input == null || input === "") return [];
  if (String(input).trim().toLowerCase() === "all") return [...BIKE_IDS];
  const raw = Array.isArray(input) ? input : String(input).split(/[\s,;&]+|and/i);
  const ids = raw.map((x) => String(x).replace(/[^\d]/g, "")).filter(Boolean);
  return [...new Set(ids)];
}

// "2026-12-15 09:00" (Hawaii) or an ISO timestamp -> epoch ms
function parseWhen(text) {
  const t = String(text || "").trim();
  const m = t.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/);
  if (m) return hawaiiToMs(m[1], m[2]);
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}

// Runs one owner action. Returns { ok, results: [{ bike, ok, message }] } where
// each message is plain words that can be read straight back to the owner.
export async function runBikeAction(action, args = {}, now = Date.now()) {
  const results = [];
  const note = (bike, ok, message) => results.push({ bike, ok, message });
  const ids = parseBikeIds(args.bikes ?? args.bike);
  const needBikes = () => !ids.length && note(null, false, "Which bike? Say a number, or \"all\".");

  const combos = args.combos && typeof args.combos === "object" ? args.combos : {};
  const comboFor = (id) => combos[id] ?? args.combo;

  switch (action) {
    case "activate": {
      if (needBikes()) break;
      for (const id of ids) {
        const r = await activateBike(id, { spot: args.spot, until: args.until, combo: comboFor(id) }, now);
        note(id, !r.error, r.error || `Bike #${id} is out for rent today at ${spotName(r.bike)} until ${r.bike.activeUntil}.`);
      }
      break;
    }
    case "deactivate": {
      if (needBikes()) break;
      for (const id of ids) {
        const r = await deactivateBike(id);
        note(id, !r.error, r.error || `Bike #${id} is off the public page.`);
      }
      break;
    }
    case "move": {
      if (needBikes()) break;
      for (const id of ids) {
        const r = await moveBike(id, args.spot);
        note(id, !r.error, r.error || `Bike #${id} is now at ${spotName(r.bike)}.`);
      }
      break;
    }
    case "code": {
      if (needBikes()) break;
      for (const id of ids) {
        const r = await setCombo(id, comboFor(id));
        note(id, !r.error, r.error || `Bike #${id}'s lockbox code is updated.`);
      }
      break;
    }
    case "rent": {
      if (needBikes()) break;
      let end = args.until ? parseWhen(args.until) : null;
      if (end == null && args.days) end = now + Number(args.days) * DAY_MS;
      if (end == null && args.hours) end = now + Number(args.hours) * 60 * 60 * 1000;
      for (const id of ids) {
        const r = await rentOut(id, { end, who: args.who, note: args.note }, now);
        note(id, !r.error, r.error || `Bike #${id} is rented${args.who ? ` to ${args.who}` : ""} until ${formatShortDate(end)}, ${formatClock(end)}.`);
      }
      break;
    }
    case "return": {
      if (needBikes()) break;
      for (const id of ids) {
        const r = await returnBike(id, now);
        note(id, !r.error, r.error || (r.was ? `Bike #${id} is back.` : `Bike #${id} wasn't marked as rented.`));
      }
      break;
    }
    default:
      note(null, false, `I don't know the action "${action}".`);
  }
  return { ok: results.length > 0 && results.every((r) => r.ok), results };
}

// ---- The day's picture --------------------------------------------------------

function bikeLine(b, now) {
  const state = bikeState(b, now);
  if (state === "out") {
    const late = isOverdue(b, now);
    return `#${b.id} OUT${b.rentalWho ? ` with ${b.rentalWho}` : ""}, due ${formatShortDate(b.rentalEnd)} ${formatClock(b.rentalEnd)}${late ? " (OVERDUE)" : ""}`;
  }
  if (state === "parked") return `#${b.id} out for rent at ${spotName(b)} until ${b.activeUntil}`;
  if (state === "closed") return `#${b.id} was out at ${spotName(b)} (past last start; time to pick it up)`;
  return `#${b.id} off`;
}

// Scheduled (delivered) bookings on a Hawaii date.
function bookingsOn(bookings, dateStr) {
  return bookings
    .filter((b) => !b.walkup && (b.status === "confirmed" || b.status === "requested") && hawaiiDateStr(b.start) === dateStr)
    .sort((a, b) => a.start - b.start);
}

function bookingLine(b) {
  const who = b.customer.name || "(no name)";
  const phone = b.customer.phone ? ` ${b.customer.phone}` : "";
  const waiting = b.status === "requested" ? " [NOT CONFIRMED YET]" : "";
  return `${formatClock(b.start)}: ${b.bikes} bike${b.bikes === 1 ? "" : "s"} at ${b.locationName} for ${who}${phone}, back ${formatShortDate(b.end)} ${formatClock(b.end)}${waiting}`;
}

// Used by GET /api/ops and the checklists. Includes lockbox codes: only ever
// show this to the owner.
export async function daySummary(now = Date.now()) {
  const [bikes, bookings] = await Promise.all([listBikes(), listBookings()]);
  const today = hawaiiDateStr(now);
  const tomorrow = addDays(today, 1);
  const recentWalkups = bookings
    .filter((b) => b.walkup && (b.status === "confirmed") && b.start > now - DAY_MS)
    .sort((a, b) => b.start - a.start);
  return {
    now,
    today,
    fleetSize: FLEET_SIZE,
    bikes: bikes.map((b) => ({
      id: b.id,
      state: bikeState(b, now),
      spot: b.spot,
      spotName: spotName(b),
      activeUntil: b.activeDay === today ? b.activeUntil : null,
      combo: b.combo,
      rentedTo: b.rentalWho || null,
      rentalKind: b.rentalRef ? (b.rentalRef === "manual" ? "private" : "walk-up") : null,
      dueBack: b.rentalEnd || null,
      overdue: isOverdue(b, now),
      note: b.rentalNote || null,
      line: bikeLine(b, now),
    })),
    pickupsToday: bookingsOn(bookings, today).map(bookingLine),
    pickupsTomorrow: bookingsOn(bookings, tomorrow).map(bookingLine),
    walkupsLast24h: recentWalkups.map(
      (b) => `#${b.bikeId} ${b.customer.name || b.waiverName} ${formatClock(b.start)}-${formatClock(b.end)} ${formatMoney(b.amountTotal)} ${b.ref}`
    ),
  };
}

// The morning and evening checklist (also what Hermes reads out on request).
// kind: "morning" | "evening". No lockbox codes in here: these go to Discord.
export async function buildChecklist(kind, now = Date.now()) {
  const s = await daySummary(now);
  const out = s.bikes.filter((b) => b.state === "out");
  const parked = s.bikes.filter((b) => b.state === "parked" || b.state === "closed");
  const off = s.bikes.filter((b) => b.state === "off");
  const lines = [];

  if (kind === "morning") {
    if (s.pickupsToday.length) lines.push("Scheduled today:", ...s.pickupsToday.map((l) => `• ${l}`));
    else lines.push("No scheduled pickups today.");
    if (out.length) lines.push("", "Still out:", ...out.map((b) => `• ${b.line}`));
    if (off.length) lines.push("", `Not out for rent today: ${off.map((b) => `#${b.id}`).join(", ")}`);
    lines.push("", 'Which bikes are going out? Tell Hermes, e.g. "activate 1 and 3 at Magic Island, codes 1111 and 2222". Nothing is out for walk-ups until you do.');
    return { title: "Good morning: which bikes go out today?", lines };
  }

  if (parked.length) lines.push("Out at the parks, go get them:", ...parked.map((b) => `• #${b.id} at ${b.spotName}`));
  else lines.push("No bikes are waiting at the parks.");
  if (out.length) lines.push("", "Out with riders:", ...out.map((b) => `• ${b.line}`));
  if (s.pickupsTomorrow.length) {
    lines.push("", "Tomorrow's scheduled pickups (charge and stage the bikes tonight):", ...s.pickupsTomorrow.map((l) => `• ${l}`));
  }
  lines.push("", "Change the lockbox codes when you pick bikes up, then tell Hermes the new ones when you put them out again.");
  return { title: parked.length ? "Evening: bring the bikes in" : "Evening bike check", lines };
}

