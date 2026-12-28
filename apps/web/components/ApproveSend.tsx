"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
import { CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";

/** One button: the phone asks for Face ID or a fingerprint, signs this one send, and the money moves. */
export function ApproveSend({ code, amount }: { code: string; amount: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function approve() {
    haptic();
    setBusy(true);
    setError("");
    try {
      const head = { "Content-Type": "application/json", "X-Web-Origin": location.origin };
      const o = await fetch(`${API}/api/transfers/${code}/approve/options`, { headers: head, cache: "no-store" });
      const opts = await o.json();
      if (!o.ok) throw new Error(opts.error ?? "Couldn't start the approval.");
      const answer = await startAuthentication({ optionsJSON: opts });
      const r = await fetch(`${API}/api/transfers/${code}/approve`, { method: "POST", headers: head, body: JSON.stringify(answer) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't go through. Try again.");
      router.push(`/r/${code}`);
    } catch (e) {
      const msg = (e as Error)?.name === "NotAllowedError" ? "Approval was cancelled. Tap Approve to try again." : (e as Error).message;
      setError(msg);
      setBusy(false);
    }
  }
  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="cta wide" disabled={busy} aria-busy={busy} onClick={approve}>
        {busy ? <><span className="spin" aria-hidden /> Waiting for your phone…</> : `Approve ${amount} with fingerprint or face`}
      </button>
    </>
  );
}
