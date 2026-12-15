import Link from "next/link";
import { CheckCircle2, Clock, KeyRound, MapPin, XCircle } from "lucide-react";
import AutoRefresh from "./AutoRefresh";
import { PHONE, PHONE_TEL } from "@/lib/booking/config";
import { REJECT_MESSAGES } from "@/lib/booking/walkup";
import { formatClock, formatDate, formatMoney } from "@/lib/booking/time";
import { returnBikeAction } from "@/app/book/confirmed/actions";

const btn = "inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 font-medium transition";

function Status({ icon: Icon, tone, title, children }) {
  return (
    <div className="text-center">
      <Icon className={`mx-auto h-14 w-14 ${tone}`} />
      <h1 className="mt-4 text-3xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-3 text-slate-600">{children}</div>
    </div>
  );
}

// The confirmation page for a parked-bike rental. `bike` is the bike's record
// (with the lockbox code); the code only shows while this rental still has the bike.
export default function WalkupConfirmed({ booking: b, bike, spot }) {
  const holdsBike = bike && bike.rentalSession === b.id;

  if (b.status === "confirmed" && holdsBike) {
    return (
      <>
        <Status icon={CheckCircle2} tone="text-emerald-500" title="You're good to go!">
          <p>Mahalo{b.customer.name ? `, ${b.customer.name.split(" ")[0]}` : ""}! Bike #{b.bikeId} is yours until {formatClock(b.end)}.</p>
        </Status>

        <div className="mt-6 rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-6 text-center">
          <div className="flex items-center justify-center gap-2 text-sm font-medium text-emerald-900">
            <KeyRound className="h-4 w-4" /> Lockbox code
          </div>
          <div className="mt-1 font-mono text-5xl font-bold tracking-widest text-slate-900">{bike.combo}</div>
          <p className="mt-2 flex items-center justify-center gap-1 text-sm text-slate-700">
            <MapPin className="h-4 w-4" /> {spot?.name || "the lockbox at the bike"}
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-sky-100 bg-sky-50 p-5 text-sm text-slate-700">
          <h2 className="mb-2 font-semibold text-slate-900">What to do</h2>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open the lockbox on bike #{b.bikeId} with the code. Your key is inside, with the helmet and U-lock.</li>
            <li>Wear the helmet. Lock the bike with the U-lock every time you stop.</li>
            <li>
              Be back by <strong>{formatDate(b.end)}, {formatClock(b.end)}</strong>. Lock the bike up where you found it, put
              the key back in the lockbox, then tap the button below.
            </li>
          </ol>
          <p className="mt-3 text-slate-600">
            Keep this page open or save this link. You paid {formatMoney(b.amountTotal)}. Problem? Call or text{" "}
            <a className="whitespace-nowrap text-sky-700 underline" href={`tel:${PHONE_TEL}`}>{PHONE}</a>.
          </p>
        </div>

        <form action={returnBikeAction} className="mt-6 text-center">
          <input type="hidden" name="sessionId" value={b.id} />
          <button type="submit" className={`${btn} bg-slate-900 text-white hover:bg-slate-700`}>
            I returned the bike
          </button>
          <p className="mt-2 text-xs text-slate-500">Only tap this once the bike is locked up and the key is in the lockbox.</p>
        </form>
      </>
    );
  }

  if (b.status === "confirmed") {
    return (
      <Status icon={CheckCircle2} tone="text-emerald-500" title="Bike returned. Mahalo!">
        <p>Thanks for riding with Oahu.BIKE. Your receipt is on its way{b.customer.email ? ` to ${b.customer.email}` : ""}.</p>
        <div className="mt-6">
          <Link href="/" className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
            Back to home
          </Link>
        </div>
      </Status>
    );
  }

  if (b.status === "released" || b.status === "refunded") {
    return (
      <Status icon={XCircle} tone="text-rose-500" title="We couldn't complete this rental">
        <p>{REJECT_MESSAGES[b.state] || `You were not charged. Call or text ${PHONE} and we'll help.`}</p>
        <div className="mt-6">
          <Link href={bike ? `/bike/${b.bikeId}` : "/"} className={`${btn} bg-sky-600 text-white hover:bg-sky-700`}>
            Back
          </Link>
        </div>
      </Status>
    );
  }

  // Card is in but we haven't finished checking it yet.
  return (
    <Status icon={Clock} tone="text-sky-500" title="Almost there…">
      <p>We&rsquo;re checking your card. Your lockbox code will show here in a few seconds.</p>
      <AutoRefresh seconds={2} />
    </Status>
  );
}
