"use client";

import { useState } from "react";
import { BadgeCheck, CreditCard, FileSignature, KeyRound, Loader2, ShieldCheck } from "lucide-react";

const steps = [
  { icon: FileSignature, label: "Sign" },
  { icon: ShieldCheck, label: "Verify ID" },
  { icon: CreditCard, label: "Pay" },
  { icon: KeyRound, label: "Get code" },
];

// Rental options, the waiver, and the first step of a walk-up rental.
export default function WalkupForm({ bikeId, options, waiver, summary, phone }) {
  const [rental, setRental] = useState(options[0].id);
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const chosen = options.find((o) => o.id === rental);

  async function go(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/bikes/${bikeId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rental, waiverName: name, agreed }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.url) {
        window.location.href = body.url;
        return;
      }
      setError(body.error || "That didn't work. Please try again.");
    } catch {
      setError(`We couldn't reach the server. Check your signal and try again, or call or text ${phone}.`);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={go} className="space-y-6">
      <ol className="flex items-center justify-between gap-1 text-xs text-slate-600">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-1 flex-col items-center gap-1 text-center">
            <span className={`flex h-9 w-9 items-center justify-center rounded-full ${i === 0 ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-500"}`}>
              <s.icon className="h-4 w-4" />
            </span>
            <span className={i === 0 ? "font-medium text-slate-900" : ""}>{s.label}</span>
          </li>
        ))}
      </ol>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-800">How long?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((o) => (
            <label
              key={o.id}
              className={`cursor-pointer rounded-2xl border-2 bg-white p-4 transition ${rental === o.id ? "border-sky-500 shadow-md" : "border-slate-200 hover:border-sky-200"}`}
            >
              <input type="radio" name="rental" value={o.id} checked={rental === o.id} onChange={() => setRental(o.id)} className="sr-only" />
              <div className="flex items-baseline justify-between">
                <span className="font-semibold text-slate-900">{o.label}</span>
                <span className="text-2xl font-bold text-slate-900">{o.price}</span>
              </div>
              <div className="mt-1 text-sm text-slate-600">{o.blurb}</div>
            </label>
          ))}
        </div>
      </fieldset>

      <section>
        <h2 className="mb-2 text-sm font-medium text-slate-800">{waiver.title}</h2>
        <div className="max-h-56 space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          {waiver.sections.map((s) => (
            <p key={s.heading}>
              <strong className="text-slate-900">{s.heading}.</strong> {s.body}
            </p>
          ))}
        </div>
        <label className="mt-3 flex items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4" required />
          <span>{summary}</span>
        </label>
        <label className="mt-3 block text-sm font-medium text-slate-800">
          Type your full name to sign
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            placeholder="First and last name, as on your ID"
            required
            className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-normal"
          />
        </label>
      </section>

      <div className="rounded-2xl border border-sky-100 bg-sky-50 p-4 text-sm text-slate-700">
        <p className="flex items-start gap-2">
          <BadgeCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-sky-600" />
          <span>
            Next you&rsquo;ll take a quick photo of your ID and a selfie (about a minute, run by Stripe), then pay with a
            <strong> credit or debit card</strong> (no prepaid or gift cards). The lockbox code appears the moment the card goes through.
          </span>
        </p>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <button
        type="submit"
        disabled={busy || !agreed || name.trim().length < 5}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-5 py-4 text-lg font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
        {busy ? "One moment…" : `Sign and verify my ID (${chosen.price})`}
      </button>
    </form>
  );
}
