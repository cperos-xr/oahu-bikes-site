// Server-only. Tells you about bookings on every channel that's switched on,
// so a request is never sitting unseen in one inbox:
//
//   ntfy     NTFY_TOPIC         push to your phone. New requests and reminders
//                               go out at max priority (long vibration bursts
//                               and a pop-over). Install the ntfy app and
//                               subscribe to the topic.
//            NTFY_TOKEN         optional access token (needed for calls and
//                               reserved topics)
//            NTFY_CALL          optional: "yes" or +1808... to have ntfy phone
//                               you and read the alert out loud. Needs a paid
//                               ntfy.sh plan and a verified number.
//            NTFY_SERVER        optional, defaults to https://ntfy.sh
//   Bark     BARK_KEY           iPhone alarm. Install the free Bark app and copy
//                               the key from its URL (api.day.app/<key>/...).
//                               New requests start as polite banners; if you
//                               don't tap one, "alarm" alerts go out as critical
//                               (through silent and Do Not Disturb, ringing for
//                               30 seconds). Tapping any alert stops the alarm.
//            BARK_SERVER        optional, defaults to https://api.day.app
//   Discord  DISCORD_WEBHOOK_URL  posts to a channel (Hermes can watch it)
//            DISCORD_MENTION      optional, e.g. <@123456789> to ping you
//   Email    RESEND_API_KEY + BOOKING_EMAIL_FROM (see email.js)
//
// Alert trouble must never break a booking, so every channel logs and moves on.

import { formatClock, formatDate, formatMoney } from "./time";
import { sendOwnerEmail } from "./email";
import { ackUrl } from "./ack";
import { adminOrigin } from "./cf-access";

const URGENT = new Set(["requested", "reminder", "alarm"]);

export function alertChannels() {
  return {
    ntfy: Boolean(process.env.NTFY_TOPIC),
    bark: Boolean(barkKey()),
    call: Boolean(process.env.NTFY_TOPIC && process.env.NTFY_CALL && process.env.NTFY_TOKEN),
    discord: Boolean(process.env.DISCORD_WEBHOOK_URL),
  };
}

function headline(kind, b) {
  const who = b.customer.name || "Someone";
  const what = `${b.bikes} bike${b.bikes === 1 ? "" : "s"}`;
  return {
    requested: `NEW BOOKING REQUEST: ${who}, ${what}, ${formatDate(b.start)}`,
    reminder: `STILL WAITING: ${who} needs a call (${what}, ${formatDate(b.start)})`,
    alarm: `BOOKING NOT SEEN: ${who}, ${what}, ${formatDate(b.start)}. Tap to stop the alarm`,
    confirmed: `Confirmed and charged: ${b.ref}, ${formatMoney(b.amountTotal)}`,
    declined: `Declined: ${b.ref}, card hold released`,
    cancelled: `Cancelled: ${b.ref}, refunded ${formatMoney(b.amountTotal)}`,
    overbooked: `Auto-released ${b.ref}: those bikes were already taken`,
    expired: `Card hold expired: ${b.ref} was never confirmed`,
  }[kind];
}

function summary(b) {
  return [
    `${b.bikes} × ${b.rentalLabel}, ${formatMoney(b.amountTotal)}`,
    `Pickup ${formatDate(b.start)} at ${formatClock(b.start)}, ${b.locationName}`,
    `${b.customer.name || "(no name)"} · ${b.customer.phone || "no phone"}`,
    ...(b.notes ? [`Staying at: ${b.notes}`] : []),
    ...(b.partner ? [`Via partner page: ${b.partner}`] : []),
    `Ref ${b.ref}`,
  ];
}

function nextStep(kind) {
  if (!URGENT.has(kind)) return null;
  return "Tap to stop the alarm. Then call or text them and Confirm & charge (or Decline) in /admin. They are NOT charged until you confirm.";
}

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function sendNtfy(kind, b, origin) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic) return;
  const urgent = URGENT.has(kind);
  const admin = adminOrigin() ? `${adminOrigin()}/admin` : origin ? `${origin}/admin` : null;
  const actions = [];
  if (admin) actions.push({ action: "view", label: "Open bookings", url: admin });
  if (urgent && b.customer.phone) {
    actions.push({ action: "view", label: "Call customer", url: `tel:${b.customer.phone.replace(/[^\d+]/g, "")}` });
  }
  const token = process.env.NTFY_TOKEN;
  await postJson(
    (process.env.NTFY_SERVER || "https://ntfy.sh").replace(/\/+$/, "") + "/",
    {
      topic,
      title: headline(kind, b),
      message: [...summary(b), ...(nextStep(kind) ? ["", nextStep(kind)] : [])].join("\n"),
      priority: urgent ? 5 : 3,
      tags: urgent ? ["rotating_light", "bike"] : ["bike"],
      ...(admin ? { click: admin } : {}),
      ...(actions.length ? { actions } : {}),
      // A phone call only for brand-new requests, not every reminder.
      ...(kind === "requested" && process.env.NTFY_CALL && token ? { call: process.env.NTFY_CALL } : {}),
    },
    token ? { Authorization: `Bearer ${token}` } : {}
  );
}

// Accepts the bare key or the whole URL the Bark app shows.
function barkKey() {
  const raw = (process.env.BARK_KEY || "").trim();
  const m = raw.match(/^https?:\/\/[^/]+\/([^/?#]+)/);
  return m ? m[1] : raw;
}

async function sendBark(kind, b, origin) {
  const key = barkKey();
  if (!key) return;
  const urgent = URGENT.has(kind);
  const server = (process.env.BARK_SERVER || "https://api.day.app").replace(/\/+$/, "");
  const body = [...summary(b), ...(nextStep(kind) ? ["", nextStep(kind)] : [])].join("\n");
  const params = new URLSearchParams({
    group: "Oahu.BIKE",
    // Tapping an urgent alert marks it seen (stops the alarm), then opens /admin.
    url: urgent ? ackUrl(origin, b.id) : `${(adminOrigin() || origin || "https://www.oahu.bike").replace(/\/+$/, "")}/admin`,
    // Polite first: time-sensitive banners follow the silent switch. Only an
    // unseen request turns critical (plays through silent and Do Not
    // Disturb; call=1 rings for 30s).
    ...(kind === "alarm"
      ? { level: "critical", volume: "10", sound: "alarm", call: "1" }
      : { level: urgent ? "timeSensitive" : "active" }),
  });
  const url = `${server}/${encodeURIComponent(key)}/${encodeURIComponent(headline(kind, b))}/${encodeURIComponent(body)}?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`bark ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function sendDiscord(kind, b, origin) {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return;
  const urgent = URGENT.has(kind);
  const mention = urgent && process.env.DISCORD_MENTION ? `${process.env.DISCORD_MENTION} ` : "";
  const lines = [
    `${mention}**${headline(kind, b)}**`,
    ...summary(b),
    ...(b.customer.email ? [b.customer.email] : []),
    ...(nextStep(kind) ? [`_${nextStep(kind)}_`] : []),
    ...(adminOrigin() || origin ? [`${adminOrigin() || origin}/admin`] : []),
  ];
  await postJson(url, {
    username: "Oahu.BIKE bookings",
    content: lines.join("\n").slice(0, 1900),
    // Only ever ping the people named in DISCORD_MENTION, never @everyone.
    allowed_mentions: { parse: [], users: [...(process.env.DISCORD_MENTION || "").matchAll(/<@!?(\d+)>/g)].map((m) => m[1]) },
  });
}

export async function alertOwner(kind, booking, { origin } = {}) {
  const jobs = [sendBark(kind, booking, origin), sendNtfy(kind, booking, origin)];
  // The repeating alarm is for your phone only; Discord and email would fill
  // up with copies of it.
  if (kind !== "alarm") jobs.push(sendDiscord(kind, booking, origin));
  if (kind !== "reminder" && kind !== "alarm") jobs.push(sendOwnerEmail(kind, booking, { origin }));
  for (const result of await Promise.allSettled(jobs)) {
    if (result.status === "rejected") console.error(`[alert ${kind}]`, result.reason);
  }
}

// A plain notice that isn't a booking request: a parked bike was rented or
// returned, the morning and evening bike checklists, a card turned away.
// Goes to Bark and Discord (Hermes can read the channel). `urgent` makes the
// Bark banner time-sensitive; nothing here ever rings the critical alarm.
export async function notifyOwner({ title, lines = [], urgent = false, url } = {}) {
  const key = barkKey();
  const server = (process.env.BARK_SERVER || "https://api.day.app").replace(/\/+$/, "");
  const link = url || `${(adminOrigin() || process.env.SITE_URL || "https://www.oahu.bike").replace(/\/+$/, "")}/admin`;
  const jobs = [];
  if (key) {
    const params = new URLSearchParams({ group: "Oahu.BIKE bikes", url: link, level: urgent ? "timeSensitive" : "active" });
    jobs.push(
      fetch(`${server}/${encodeURIComponent(key)}/${encodeURIComponent(title)}/${encodeURIComponent(lines.join("\n") || " ")}?${params}`).then(
        async (res) => {
          if (!res.ok) throw new Error(`bark ${res.status}: ${(await res.text()).slice(0, 200)}`);
        }
      )
    );
  }
  if (process.env.DISCORD_WEBHOOK_URL) {
    const mention = urgent && process.env.DISCORD_MENTION ? `${process.env.DISCORD_MENTION} ` : "";
    jobs.push(
      postJson(process.env.DISCORD_WEBHOOK_URL, {
        username: "Oahu.BIKE bikes",
        content: [`${mention}**${title}**`, ...lines].join("\n").slice(0, 1900),
        allowed_mentions: { parse: [], users: [...(process.env.DISCORD_MENTION || "").matchAll(/<@!?(\d+)>/g)].map((m) => m[1]) },
      })
    );
  }
  for (const result of await Promise.allSettled(jobs)) {
    if (result.status === "rejected") console.error("[notify]", result.reason);
  }
}
