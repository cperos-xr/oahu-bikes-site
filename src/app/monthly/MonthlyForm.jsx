"use client";

import * as React from "react";
import { MONTHLY_MAX_BIKES, MONTHLY_PRICE_CENTS, MONTHLY_TERMS } from "@/lib/booking/config";
import { formatMoney } from "@/lib/booking/time";

export default function MonthlyForm() {
  const [bikes, setBikes] = React.useState(1);
  const [agreed, setAgreed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  async function go() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/monthly/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bikes, agreed }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || "Something went wrong.");
      window.location.href = data.url;
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <label className="block text-sm font-medium text-slate-800" htmlFor="bikes">
        How many bikes?
      </label>
      <select
        id="bikes"
        value={bikes}
        onChange={(e) => setBikes(Number(e.target.value))}
        className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
      >
        {Array.from({ length: MONTHLY_MAX_BIKES }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n} bike{n === 1 ? "" : "s"}
          </option>
        ))}
      </select>
      <p className="mt-3 text-lg font-semibold text-slate-900">
        {formatMoney(MONTHLY_PRICE_CENTS * bikes)} <span className="text-sm font-normal text-slate-500">per month</span>
      </p>

      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4" />
        <span className="font-medium text-slate-800">I agree to the monthly rental terms</span>
      </label>
      <ul className="ml-7 mt-2 list-disc space-y-1 text-xs text-slate-500">
        {MONTHLY_TERMS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={go}
        disabled={!agreed || busy}
        className="mt-6 w-full rounded-2xl bg-sky-600 px-5 py-3 font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Opening secure checkout..." : "Continue to payment"}
      </button>
      <p className="mt-3 text-center text-xs text-slate-500">Secure payment by Stripe. Cancel any time.</p>
    </div>
  );
}
