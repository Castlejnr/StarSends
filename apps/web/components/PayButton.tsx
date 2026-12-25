"use client";
import { useState } from "react";
import { CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";

export function PayButton({ code, label, ghost }: { code: string; label: string; ghost?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button
        className={ghost ? "btn-ghost wide" : "cta wide"}
        disabled={busy}
        aria-busy={busy}
        onClick={async () => {
          haptic();
          setBusy(true);
          setError("");
          try {
            const r = await fetch(`${API}/api/transfers/${code}/pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.url) throw new Error(d.error ?? "Couldn't open the payment page. Try again.");
            window.location.href = d.url;
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? <><span className="spin" aria-hidden /> Opening payment…</> : label}
      </button>
    </>
  );
}
