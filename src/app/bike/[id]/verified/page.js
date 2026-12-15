import Link from "next/link";
import { CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import SimpleShell from "@/components/booking/SimpleShell";
import AutoRefresh from "@/components/booking/AutoRefresh";
import ContinueToPayment from "@/components/booking/ContinueToPayment";
import { PHONE, PHONE_TEL, RIDER_MIN_AGE } from "@/lib/booking/config";
import { getStripe } from "@/lib/booking/stripe-bookings";
import { checkVerification } from "@/lib/booking/walkup";

export const dynamic = "force-dynamic";
export const metadata = { title: "ID check | Oahu.BIKE", robots: { index: false } };

const btn = "inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 font-medium transition";

function Panel({ icon: Icon, tone, title, children }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <Icon className={`mx-auto h-12 w-12 ${tone}`} />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">{title}</h1>
      <div className="mt-3 text-slate-600">{children}</div>
    </div>
  );
}

export default async function VerifiedPage({ params, searchParams }) {
  const { id } = await params;
  const { t: token } = await searchParams;

  let check = { status: "unknown" };
  if (getStripe() && typeof token === "string") {
    try {
      check = await checkVerification(token, id);
    } catch (err) {
      console.error("[verified]", err);
    }
  }

  let body;
  if (check.status === "verified") {
    body = (
      <Panel icon={CheckCircle2} tone="text-emerald-500" title="ID verified">
        <p>Thanks{check.name ? `, ${check.name.split(" ")[0]}` : ""}! One more step: pay with a credit or debit card.</p>
        <ContinueToPayment bikeId={String(id)} token={token} />
      </Panel>
    );
  } else if (check.status === "pending") {
    body = (
      <Panel icon={Clock} tone="text-sky-500" title="Checking your ID…">
        <p>This usually takes a few seconds. Keep this page open.</p>
        <AutoRefresh />
      </Panel>
    );
  } else if (check.status === "underage") {
    body = (
      <Panel icon={ShieldAlert} tone="text-rose-500" title={`Riders must be ${RIDER_MIN_AGE} or older`}>
        <p>Sorry, we can&rsquo;t rent this bike to you.</p>
      </Panel>
    );
  } else {
    const failed = check.status === "failed";
    body = (
      <Panel icon={ShieldAlert} tone="text-amber-500" title={failed ? "We couldn't verify your ID" : "That ID check expired"}>
        <p>
          {failed ? check.reason || "" : ""} Please start again with a clear photo of a driver license, state ID or
          passport, in good light. If it keeps failing, call or text{" "}
          <a className="whitespace-nowrap text-sky-700 underline" href={`tel:${PHONE_TEL}`}>{PHONE}</a>.
        </p>
        <div className="mt-6">
          <Link href={`/bike/${id}`} className={`${btn} bg-sky-600 text-white hover:bg-sky-700`}>
            Start again
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <SimpleShell>
      <section className="mx-auto max-w-xl px-4 py-12 md:py-16">{body}</section>
    </SimpleShell>
  );
}
