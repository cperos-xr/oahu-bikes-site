import SimpleShell from "@/components/booking/SimpleShell";
import { WAIVER_SECTIONS, WAIVER_TITLE, WAIVER_VERSION } from "@/lib/booking/waiver";

export const metadata = { title: "Rental agreement | Oahu.BIKE", robots: { index: false } };

export default function WaiverPage() {
  return (
    <SimpleShell>
      <section className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">{WAIVER_TITLE}</h1>
        <p className="mt-1 text-sm text-slate-500">Version {WAIVER_VERSION}</p>
        <div className="mt-6 space-y-4 text-slate-700">
          {WAIVER_SECTIONS.map((s) => (
            <p key={s.heading}>
              <strong className="text-slate-900">{s.heading}.</strong> {s.body}
            </p>
          ))}
        </div>
      </section>
    </SimpleShell>
  );
}
