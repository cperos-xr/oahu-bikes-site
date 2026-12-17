import SimpleShell from "@/components/booking/SimpleShell";
import MonthlyForm from "./MonthlyForm";
import { MONTHLY_PRICE_CENTS, PHONE, PHONE_TEL } from "@/lib/booking/config";
import { formatMoney } from "@/lib/booking/time";

export const metadata = {
  title: "Monthly e-bike rental | Oahu E-bikes",
  description: "Rent an electric bike in Honolulu by the month.",
  // A private link you send to one person, so keep it out of search.
  robots: { index: false, follow: false },
};

export default function MonthlyPage() {
  const price = formatMoney(MONTHLY_PRICE_CENTS);
  return (
    <SimpleShell>
      <section className="mx-auto max-w-xl px-4 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">Monthly e-bike rental</h1>
        <p className="mt-3 text-slate-600">
          Have an electric bike for your whole stay or your daily commute in Honolulu. {price} per bike, per month,
          with helmet and U-lock included. Pick 1 to 3 months and pay once, up front.
        </p>
        <MonthlyForm />
        <p className="mt-6 text-center text-sm text-slate-600">
          Questions first? Call or text{" "}
          <a className="text-sky-700 hover:underline" href={`tel:${PHONE_TEL}`}>
            {PHONE}
          </a>
          .
        </p>
      </section>
    </SimpleShell>
  );
}
