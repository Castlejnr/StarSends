"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { errText, CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";

/**
 * Card or bank: the payment partner opens in its own tab with the details already filled in,
 * and this tab turns into the live tracker (Paid, Locked, Delivered), like Wise.
 */
export function PayButton({ code, label, ghost }: { code: string; label: string; ghost?: boolean }) {
  const router = useRouter();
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
          // Opened right away, inside the tap, so the browser doesn't block it.
          const tab = window.open("", "_blank");
          try {
            const r = await fetch(`${API}/api/transfers/${code}/pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.url) throw new Error(errText(d.error) ?? "Couldn't open the payment page. Try again.");
            if (tab && !tab.closed) {
              tab.location.href = d.url;
              router.push(`/r/${code}`);
            } else {
              window.location.href = d.url;
            }
          } catch (e) {
            tab?.close();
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
