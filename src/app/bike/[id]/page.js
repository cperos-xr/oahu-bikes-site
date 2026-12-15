import Link from "next/link";
import { notFound } from "next/navigation";
import { Bike, Clock, MapPin, ShieldCheck, XCircle } from "lucide-react";
import SimpleShell from "@/components/booking/SimpleShell";
import WalkupForm from "@/components/booking/WalkupForm";
import { BIKE_IDS, PHONE, PHONE_TEL, RENTALS, WALKUP_RENTALS } from "@/lib/booking/config";
import { listBikes, publicBike } from "@/lib/booking/bike-store";
import { getStripe } from "@/lib/booking/stripe-bookings";
import { openHoldFor } from "@/lib/booking/walkup";
import { WAIVER_SECTIONS, WAIVER_SUMMARY, WAIVER_TITLE } from "@/lib/booking/waiver";
import { formatClock, formatMoney, timeLabel } from "@/lib/booking/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rent this e-bike | Oahu.BIKE", robots: { index: false } };

const btn = "inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 font-medium transition";

function Notice({ icon: Icon, tone, title, children }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <Icon className={`mx-auto h-12 w-12 ${tone}`} />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-3 text-slate-600">{children}</div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/book" className={`${btn} bg-sky-600 text-white hover:bg-sky-700`}>
          Book a bike for another time
        </Link>
        <a href={`tel:${PHONE_TEL}`} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          Call or text {PHONE}
        </a>
      </div>
    </div>
  );
}

export default async function BikePage({ params }) {
  const { id } = await params;
  if (!BIKE_IDS.includes(String(id))) notFound();

  let bikes = null;
  if (getStripe()) {
    try {
      bikes = (await listBikes()).map((b) => publicBike(b));
    } catch (err) {
      console.error("[bike page]", err);
    }
  }
  const bike = bikes?.find((b) => b.id === String(id));

  let body;
  if (!bike) {
    body = (
      <Notice icon={XCircle} tone="text-slate-400" title="We can't check this bike right now">
        <p>Please try again in a moment, or call or text us and we&rsquo;ll sort you out.</p>
      </Notice>
    );
  } else if (bike.state === "out") {
    body = (
      <Notice icon={Clock} tone="text-amber-500" title={`Bike #${id} is out on a ride`}>
        <p>
          It should be back around {formatClock(bike.backAt)}.
          {others(bikes, bike).length ? "" : " Book ahead and we'll have one ready for you."}
        </p>
        <Others bikes={bikes} bike={bike} />
      </Notice>
    );
  } else if (bike.state === "parked") {
    const hold = await openHoldFor(id).catch(() => null);
    if (hold) {
      body = (
        <Notice icon={Clock} tone="text-amber-500" title="Someone is paying for this bike">
          <p>If they don&rsquo;t finish, it opens up again around {formatClock(hold.until)}. Refresh this page then.</p>
          <Others bikes={bikes} bike={bike} />
        </Notice>
      );
    } else {
      body = (
        <div className="space-y-6">
          <div className="rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-6">
            <h1 className="text-2xl font-semibold text-slate-900 md:text-3xl">Bike #{id} is ready to ride</h1>
            <p className="mt-2 flex items-center gap-2 text-slate-700">
              <MapPin className="h-4 w-4 text-emerald-600" /> {bike.spotName} · rent it until {timeLabel(bike.availableUntil)} today
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Charged and locked with a helmet and U-lock inside the lockbox.
            </p>
          </div>
          <WalkupForm
            bikeId={String(id)}
            phone={PHONE}
            options={WALKUP_RENTALS.map((r) => ({
              id: r,
              label: RENTALS[r].label,
              blurb: RENTALS[r].blurb,
              price: formatMoney(RENTALS[r].pricePerBike),
            }))}
            waiver={{ title: WAIVER_TITLE, sections: WAIVER_SECTIONS }}
            summary={WAIVER_SUMMARY}
          />
        </div>
      );
    }
  } else {
    body = (
      <Notice icon={Bike} tone="text-sky-500" title={bike.state === "closed" ? "This bike is done for the day" : "This bike isn't out for rent today"}>
        <p>
          You can still book a bike for another day or a later time. We bring it to a park and you get the lockbox code
          after booking.
        </p>
        <Others bikes={bikes} bike={bike} />
      </Notice>
    );
  }

  return (
    <SimpleShell>
      <section className="mx-auto max-w-2xl px-4 py-10 md:py-14">{body}</section>
    </SimpleShell>
  );
}

// Other bikes parked at the same spot, free right now.
function others(bikes, bike) {
  return bikes.filter((b) => b.id !== bike.id && b.state === "parked" && b.spot === bike.spot);
}

function Others({ bikes, bike }) {
  const list = others(bikes, bike);
  if (!list.length) return null;
  return (
    <p className="mt-4 text-sm">
      Another bike here is ready:{" "}
      {list.map((b, i) => (
        <span key={b.id}>
          {i > 0 && ", "}
          <Link href={`/bike/${b.id}`} className="font-medium text-sky-700 underline">
            bike #{b.id}
          </Link>
        </span>
      ))}
      .
    </p>
  );
}
