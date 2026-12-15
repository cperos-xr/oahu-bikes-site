"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

// Their ID passed: ask the server for the card checkout and go there.
export default function ContinueToPayment({ bikeId, token }) {
  const [error, setError] = useState("");
  const started = useRef(false);

  async function go() {
    setError("");
    try {
      const res = await fetch(`/api/bikes/${bikeId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.url) {
        window.location.href = body.url;
        return;
      }
      setError(body.error || "We couldn't start checkout.");
    } catch {
      setError("We couldn't reach the server. Check your signal and try again.");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="mt-6 space-y-3">
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>
        <button onClick={go} className="rounded-2xl bg-sky-600 px-5 py-3 font-medium text-white hover:bg-sky-700">
          Try again
        </button>
      </div>
    );
  }
  return (
    <p className="mt-6 flex items-center justify-center gap-2 text-slate-600">
      <Loader2 className="h-5 w-5 animate-spin" /> Taking you to payment…
    </p>
  );
}
