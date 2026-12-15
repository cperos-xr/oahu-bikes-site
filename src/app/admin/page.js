import { ExternalLink, LogOut, Phone } from "lucide-react";
import SimpleShell from "@/components/booking/SimpleShell";
import { BLACKOUTS, FLEET_SIZE } from "@/lib/booking/config";
import { emailConfigured } from "@/lib/booking/email";
import { alertChannels } from "@/lib/booking/alerts";
import { getStripe, listBookings } from "@/lib/booking/stripe-bookings";
import { adminConfigured, isAdmin } from "@/lib/booking/server-utils";
import { accessConfigured, adminOrigin } from "@/lib/booking/cf-access";
import { formatMoney, formatRange } from "@/lib/booking/time";
import { bikeAction, cancelAction, confirmAction, declineAction, loginAction, logoutAction } from "./actions";
import { bikeState, isOverdue, listBikes, spotName } from "@/lib/booking/bike-store";
import { parkingSpots, WALKUP_LAST_START } from "@/lib/booking/config";
import { formatClock } from "@/lib/booking/time";
import ConfirmSubmit from "./ConfirmSubmit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bookings | Oahu.BIKE", robots: { index: false, follow: false } };

const ACTIVE = new Set(["confirmed", "pending", "hold"]);

function ago(ms) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`;
}

function badge(b) {
  if (b.status === "released") {
    return {
      declined: ["Declined (hold released)", "bg-slate-200 text-slate-700"],
      overbooked: ["Auto-released (overlap)", "bg-rose-100 text-rose-800"],
    }[b.state] || ["Card hold expired", "bg-slate-200 text-slate-700"];
  }
  if (b.status === "refunded") {
    if (b.state === "overbooked") return ["Auto-refunded (overlap)", "bg-rose-100 text-rose-800"];
    return ["Refunded", "bg-slate-200 text-slate-700"];
  }
  return {
    requested: b.walkup ? ["Checking the card", "bg-sky-100 text-sky-800"] : ["Needs your OK", "bg-amber-200 text-amber-900"],
    confirmed: ["Confirmed", "bg-emerald-100 text-emerald-800"],
    pending: ["Payment processing", "bg-amber-100 text-amber-800"],
    hold: ["In checkout", "bg-sky-100 text-sky-800"],
  }[b.status] || ["Payment failed", "bg-red-100 text-red-800"];
}

function Panel({ children }) {
  return <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">{children}</div>;
}

function BookingItem({ b }) {
  const [label, cls] = badge(b);
  const dashboard = b.paymentIntentId
    ? `https://dashboard.stripe.com/${b.livemode ? "" : "test/"}payments/${b.paymentIntentId}`
    : null;
  const canCancel = b.status === "confirmed" || b.status === "hold";
  const requested = b.status === "requested" && !b.walkup;
  return (
    <li className={`rounded-2xl border bg-white p-4 md:p-5 ${requested ? "border-amber-400 ring-2 ring-amber-200" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold text-slate-900">{formatRange(b.start, b.end)}</div>
          <div className="text-sm text-slate-600">
            {b.bikes} × {b.rentalLabel} · {b.locationName}
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${cls}`}>{label}</span>
      </div>

      <div className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-700 sm:grid-cols-2">
        <div>{b.customer.name || <span className="text-slate-400">No name yet</span>}</div>
        {b.customer.phone && (
          <a className="text-sky-700 hover:underline" href={`tel:${b.customer.phone}`}>{b.customer.phone}</a>
        )}
        {b.customer.email && (
          <a className="text-sky-700 hover:underline" href={`mailto:${b.customer.email}`}>{b.customer.email}</a>
        )}
        {b.notes && <div>Staying at: {b.notes}</div>}
        {b.walkup && (
          <div className="sm:col-span-2 text-slate-600">
            Parked-bike rental, bike #{b.bikeId} · signed &ldquo;{b.waiverName}&rdquo; · {b.cardBrand || "card"} {b.cardFunding || ""} ····{b.cardLast4 || "?"}
            {b.identityId ? (
              <>
                {" "}·{" "}
                <a className="text-sky-700 hover:underline" target="_blank" rel="noreferrer" href={`https://dashboard.stripe.com/${b.livemode ? "" : "test/"}identity/verification-sessions/${b.identityId}`}>
                  ID verified, see the check
                </a>
              </>
            ) : (
              " · ID check was off"
            )}
          </div>
        )}
        {b.partner && <div>Via partner page: {b.partner}</div>}
      </div>

      {requested && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          <p>
            Requested {ago(b.paidAt ?? b.createdAt)}. Their card is authorized for {formatMoney(b.amountTotal)} but{" "}
            <strong>not charged</strong>. Call or text them, then confirm or decline.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {b.customer.phone && (
              <a
                href={`tel:${b.customer.phone}`}
                className="flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900 hover:bg-amber-100"
              >
                <Phone className="h-4 w-4" /> Call {b.customer.name ? b.customer.name.split(" ")[0] : "them"}
              </a>
            )}
            <form action={confirmAction}>
              <input type="hidden" name="sessionId" value={b.id} />
              <ConfirmSubmit
                message={`Confirm ${b.ref} and charge their card ${formatMoney(b.amountTotal)}? They'll get a confirmation email.`}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Confirm &amp; charge {formatMoney(b.amountTotal)}
              </ConfirmSubmit>
            </form>
            <form action={declineAction}>
              <input type="hidden" name="sessionId" value={b.id} />
              <ConfirmSubmit
                message={`Decline ${b.ref}? The card hold is released (they pay nothing) and they get an email saying you couldn't confirm.`}
                className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                Decline
              </ConfirmSubmit>
            </form>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm">
        <span className="text-slate-500">
          {b.ref} · {formatMoney(b.amountTotal)}
          {b.amountDiscount > 0 ? ` (guest code, ${formatMoney(b.amountDiscount)} off)` : ""}
          {b.amountRefunded > 0 && ` · refunded ${formatMoney(b.amountRefunded)}`}
        </span>
        <div className="flex items-center gap-4">
          {dashboard && (
            <a href={dashboard} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-slate-600 hover:text-slate-900">
              Stripe <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {canCancel && (
            <form action={cancelAction}>
              <input type="hidden" name="sessionId" value={b.id} />
              <ConfirmSubmit
                message={
                  b.status === "hold"
                    ? "Release this unpaid checkout hold?"
                    : `Cancel ${b.ref} and refund ${formatMoney(b.amountTotal)} in full?`
                }
                className="rounded-xl border border-rose-200 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                {b.status === "hold" ? "Release hold" : "Cancel & refund"}
              </ConfirmSubmit>
            </form>
          )}
        </div>
      </div>
    </li>
  );
}

const field = "rounded-lg border border-slate-300 px-2 py-1 text-sm";
const smallBtn = "rounded-xl border px-3 py-1.5 text-sm font-medium disabled:opacity-50";

function BikeCard({ bike, now }) {
  const state = bikeState(bike, now);
  const late = isOverdue(bike, now);
  const badgeCls = {
    off: "bg-slate-100 text-slate-600",
    parked: "bg-emerald-100 text-emerald-800",
    closed: "bg-amber-100 text-amber-900",
    out: late ? "bg-rose-100 text-rose-800" : "bg-sky-100 text-sky-800",
  }[state];
  const badgeText = {
    off: "Off today",
    parked: `Out for rent until ${bike.activeUntil}`,
    closed: "Past last start: go get it",
    out: late ? "OVERDUE" : "Rented out",
  }[state];
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-slate-900">
          Bike #{bike.id}
          <span className="ml-2 font-normal text-slate-500">{bike.spot ? spotName(bike) : "no spot yet"}</span>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${badgeCls}`}>{badgeText}</span>
      </div>

      {state === "out" ? (
        <div className="mt-3 space-y-2 text-sm text-slate-700">
          <div>
            {bike.rentalRef === "manual" ? "Rented by you" : "Rented from the QR page"}
            {bike.rentalWho ? ` to ${bike.rentalWho}` : ""}, due back {formatClock(bike.rentalEnd)}
            {bike.rentalNote ? ` · ${bike.rentalNote}` : ""}.
          </div>
          <form action={bikeAction}>
            <input type="hidden" name="action" value="return" />
            <input type="hidden" name="bike" value={bike.id} />
            <button type="submit" className={`${smallBtn} border-slate-300 text-slate-800 hover:bg-slate-50`}>Mark returned</button>
          </form>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <form action={bikeAction} className="flex flex-wrap items-end gap-2 text-sm">
            <input type="hidden" name="action" value="activate" />
            <input type="hidden" name="bike" value={bike.id} />
            <label className="text-slate-600">
              Spot
              <select name="spot" defaultValue={bike.spot || ""} className={`${field} ml-1`} required>
                <option value="" disabled>pick…</option>
                {parkingSpots().map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </label>
            <label className="text-slate-600">
              Lockbox code
              <input name="combo" defaultValue="" placeholder={bike.combo ? "keep current" : "required"} className={`${field} ml-1 w-28`} />
            </label>
            <label className="text-slate-600">
              Last start
              <input name="until" type="time" defaultValue={bike.activeUntil || WALKUP_LAST_START} className={`${field} ml-1`} />
            </label>
            <button type="submit" className={`${smallBtn} border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700`}>
              {state === "off" ? "Put out today" : "Update"}
            </button>
          </form>
          <div className="flex flex-wrap items-end gap-3">
            {state !== "off" && (
              <form action={bikeAction}>
                <input type="hidden" name="action" value="deactivate" />
                <input type="hidden" name="bike" value={bike.id} />
                <button type="submit" className={`${smallBtn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Take off the page</button>
              </form>
            )}
            <form action={bikeAction} className="flex flex-wrap items-end gap-2 text-sm">
              <input type="hidden" name="action" value="rent" />
              <input type="hidden" name="bike" value={bike.id} />
              <input name="who" placeholder="Rented to…" className={`${field} w-32`} required />
              <input name="days" type="number" min="1" max="30" defaultValue="1" className={`${field} w-16`} title="days" />
              <span className="text-slate-500">days</span>
              <button type="submit" className={`${smallBtn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Rent it out</button>
            </form>
          </div>
        </div>
      )}
    </li>
  );
}

function BikesPanel({ bikes, now }) {
  if (!bikes.length) return null;
  return (
    <section id="bikes">
      <h2 className="text-lg font-semibold text-slate-900">Bikes</h2>
      <p className="mb-3 mt-1 text-sm text-slate-600">
        &ldquo;Put out today&rdquo; opens a bike&rsquo;s QR page for rent until its last start time, and it switches itself off
        at midnight. Set the lockbox code you just put on it. Riders only see the code after ID, card and waiver.
      </p>
      <ul className="grid gap-3 md:grid-cols-2">
        {bikes.map((b) => (
          <BikeCard key={b.id} bike={b} now={now} />
        ))}
      </ul>
    </section>
  );
}

function SetupStatus() {
  const key = process.env.STRIPE_SECRET_KEY || "";
  const live = /^(sk|rk)_live_/.test(key);
  const alerts = alertChannels();
  const items = [
    [`Stripe: ${live ? "LIVE mode" : "test mode"}`, true],
    ["Webhook secret", Boolean(process.env.STRIPE_WEBHOOK_SECRET)],
    ["iPhone alarm (Bark)", alerts.bark],
    ["Phone alerts (ntfy)", alerts.ntfy],
    ["Discord alerts", alerts.discord],
    ["Booking emails", emailConfigured()],
    ["Hermes access (OPS_API_SECRET)", Boolean(process.env.OPS_API_SECRET)],
    ...(alerts.call ? [["Phone call on new requests", true]] : []),
    ["SITE_URL", Boolean(process.env.SITE_URL)],
  ];
  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {items.map(([label, ok]) => (
        <span key={label} className={`rounded-full px-2.5 py-1 ${ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
          {ok ? "✓" : "✗"} {label}
        </span>
      ))}
      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
        Fleet: {FLEET_SIZE} bikes · {BLACKOUTS.length} blackout{BLACKOUTS.length === 1 ? "" : "s"}
      </span>
    </div>
  );
}

function Frame({ children }) {
  return (
    <SimpleShell>
      <section className="mx-auto max-w-4xl space-y-6 px-4 py-10">{children}</section>
    </SimpleShell>
  );
}

export default async function AdminPage({ searchParams }) {
  const sp = await searchParams;

  if (!adminConfigured()) {
    return (
      <Frame>
        <Panel>
          <h1 className="text-2xl font-semibold text-slate-900">Bookings admin</h1>
          <p className="mt-2 text-slate-600">
            Set an <code>ADMIN_PASSWORD</code> environment variable (in Vercel → Settings → Environment Variables) and redeploy
            to turn this page on.
          </p>
        </Panel>
      </Frame>
    );
  }

  if (!(await isAdmin())) {
    if (accessConfigured()) {
      const home = adminOrigin();
      return (
        <Frame>
          <Panel>
            <h1 className="text-2xl font-semibold text-slate-900">Bookings admin</h1>
            <p className="mt-2 text-slate-600">
              Sign-in is handled by Cloudflare.{" "}
              {home ? (
                <>
                  Open <a className="font-medium underline" href={`${home}/admin`}>{home.replace("https://", "")}/admin</a> and
                  enter the email code.
                </>
              ) : (
                "Open the admin address and enter the email code."
              )}
            </p>
          </Panel>
        </Frame>
      );
    }
    return (
      <Frame>
        <Panel>
          <h1 className="text-2xl font-semibold text-slate-900">Bookings admin</h1>
          <form action={loginAction} className="mt-4 max-w-sm space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input
                type="password"
                name="password"
                required
                autoComplete="current-password"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>
            {sp.error === "login" && <p className="text-sm text-red-600">That password didn&rsquo;t match.</p>}
            <button type="submit" className="rounded-xl bg-sky-600 px-4 py-2 font-medium text-white hover:bg-sky-700">
              Sign in
            </button>
          </form>
        </Panel>
      </Frame>
    );
  }

  if (!getStripe()) {
    return (
      <Frame>
        <Panel>
          <h1 className="text-2xl font-semibold text-slate-900">Bookings admin</h1>
          <p className="mt-2 text-slate-600">
            Add your <code>STRIPE_SECRET_KEY</code> environment variable to start taking bookings.
          </p>
        </Panel>
      </Frame>
    );
  }

  let bookings = [];
  let loadFailed = false;
  try {
    bookings = await listBookings();
  } catch (err) {
    console.error("[admin]", err);
    loadFailed = true;
  }

  let bikes = [];
  try {
    bikes = await listBikes();
  } catch (err) {
    console.error("[admin bikes]", err);
  }
  const now = Date.now();
  const waiting = bookings.filter((b) => b.status === "requested" && !b.walkup).sort((a, b) => a.start - b.start);
  const upcoming = bookings.filter((b) => ACTIVE.has(b.status) && b.end >= now).sort((a, b) => a.start - b.start);
  const past = bookings
    .filter((b) => !upcoming.includes(b) && !waiting.includes(b) && b.status !== "hold" && b.status !== "expired")
    .sort((a, b) => b.start - a.start)
    .slice(0, 50);

  return (
    <Frame>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Bookings</h1>
        {accessConfigured() ? (
          <a href="/cdn-cgi/access/logout" className="flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
            <LogOut className="h-4 w-4" /> Sign out
          </a>
        ) : (
          <form action={logoutAction}>
            <button type="submit" className="flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </form>
        )}
      </div>
      <SetupStatus />

      {sp.bikeok && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{sp.bikeok}</p>
      )}
      {sp.bikeerr && (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{sp.bikeerr}</p>
      )}

      <BikesPanel bikes={bikes} now={now} />

      {sp.seen && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Alarm off for {sp.seen}. Call or text them, then Confirm &amp; charge or Decline below. You&rsquo;ll get a
          polite reminder every hour (7 AM to 9 PM) until you do.
        </p>
      )}
      {sp.confirmed && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {sp.confirmed} is confirmed. Their card was charged and they got a confirmation email.
        </p>
      )}
      {sp.declined && (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
          {sp.declined} was declined. The card hold is released and they got an email.
        </p>
      )}
      {(sp.error === "confirmed" || sp.error === "declined") && (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          That didn&rsquo;t go through. Refresh and try again, or handle the payment in the Stripe dashboard.
        </p>
      )}
      {sp.done && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {sp.done} was cancelled. Any payment was refunded in full and the bikes are free again.
        </p>
      )}
      {sp.error === "cancel" && (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          Couldn&rsquo;t cancel that booking. Try again, or refund it from the Stripe dashboard (a full refund frees the bikes).
        </p>
      )}
      {loadFailed && (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          Couldn&rsquo;t load bookings from Stripe. Check the server logs and your STRIPE_SECRET_KEY.
        </p>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-amber-900">Waiting for you ({waiting.length})</h2>
          <ul className="space-y-3">
            {waiting.map((b) => (
              <BookingItem key={b.id} b={b} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Upcoming ({upcoming.length})</h2>
        {upcoming.length ? (
          <ul className="space-y-3">
            {upcoming.map((b) => (
              <BookingItem key={b.id} b={b} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No upcoming bookings yet.</p>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Past &amp; refunded</h2>
          <ul className="space-y-3">
            {past.map((b) => (
              <BookingItem key={b.id} b={b} />
            ))}
          </ul>
        </section>
      )}
    </Frame>
  );
}
