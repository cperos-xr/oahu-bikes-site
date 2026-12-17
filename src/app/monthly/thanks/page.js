import SimpleShell from "@/components/booking/SimpleShell";
import { PHONE, PHONE_TEL } from "@/lib/booking/config";

export const metadata = { title: "Thank you | Oahu E-bikes", robots: { index: false, follow: false } };

export default function MonthlyThanks() {
  return (
    <SimpleShell>
      <section className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-3xl font-semibold text-slate-900">Mahalo, you&apos;re all set!</h1>
        <p className="mt-4 text-slate-600">
          Your rental is paid for the whole term. We&apos;ll call or text you shortly to set up your bike pickup and the rental
          agreement. Stripe has emailed your receipt.
        </p>
        <p className="mt-6 text-sm text-slate-600">
          Need us sooner? Call or text{" "}
          <a className="text-sky-700 hover:underline" href={`tel:${PHONE_TEL}`}>
            {PHONE}
          </a>
          .
        </p>
      </section>
    </SimpleShell>
  );
}
