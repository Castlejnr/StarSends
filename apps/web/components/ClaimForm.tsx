"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CLIENT_API as API } from "../lib/api";
import { haptic, Money } from "./ui";

type Method = "bank" | "keep";

export function ClaimForm({ code, k, amount, gets }: { code: string; k: string; amount: string; gets: string | null }) {
  const router = useRouter();
  const [method, setMethod] = useState<Method | null>(null);
  const [form, setForm] = useState({ account: "", provider: "", name: "" });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);

  async function decline() {
    haptic();
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`${API}/api/transfers/${code}/decline`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't go through. Try again.");
      router.push(`/r/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function send() {
    haptic();
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`${API}/api/transfers/${code}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, k, ...(method === "bank" ? form : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't go through. Try again.");
      router.push(`/r/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (confirming && method) {
    return (
      <div className="confirm" role="region" aria-label="Check before you collect">
        <p className="eyebrow">Check it</p>
        <p className="big"><Money>{method === "bank" && gets ? gets : amount}</Money></p>
        <ul className="facts">
          {method === "bank" ? (
            <>
              <li>To {form.provider}</li>
              <li>Account <span className="mono-inline">{form.account}</span></li>
              <li>Name {form.name}</li>
            </>
          ) : (
            <li>Kept as dollars in StarSends</li>
          )}
        </ul>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="btn-row">
          <button className="btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>Back</button>
          <button className="cta" disabled={busy} aria-busy={busy} onClick={send}>
            {busy ? <><span className="spin" aria-hidden /> Sending…</> : method === "bank" ? "Send to my account" : "Keep it"}
          </button>
        </div>
      </div>
    );
  }

  if (declining) {
    return (
      <div className="confirm" role="region" aria-label="Send it back">
        <p className="eyebrow">Send it back?</p>
        <p>The guarantee contract returns <Money>{amount}</Money> to the sender right away. You won&apos;t get this money.</p>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="btn-row">
          <button className="btn-ghost" disabled={busy} onClick={() => setDeclining(false)}>Keep it</button>
          <button className="cta danger" disabled={busy} aria-busy={busy} onClick={decline}>
            {busy ? <><span className="spin" aria-hidden /> Sending back…</> : "Send it back"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="choice" role="radiogroup" aria-label="Where it goes">
        <button type="button" role="radio" aria-checked={method === "bank"} className={`choice-row ${method === "bank" ? "on" : ""}`} onClick={() => { haptic(); setMethod("bank"); }}>
          <b>Bank or mobile money</b>
          {gets ? <small>About <Money>{gets}</Money></small> : null}
        </button>
        <button type="button" role="radio" aria-checked={method === "keep"} className={`choice-row ${method === "keep" ? "on" : ""}`} onClick={() => { haptic(); setMethod("keep"); }}>
          <b>Keep as dollars</b>
          <small>Spend or send it later from WhatsApp</small>
        </button>
      </div>
      {method ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            haptic();
            setConfirming(true);
          }}
        >
          {method === "bank" ? (
            <>
              <label>Account or mobile money number<input value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} required inputMode="numeric" autoComplete="off" /></label>
              <label>Bank or provider<input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} required /></label>
              <label>Name on the account<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoComplete="name" /></label>
            </>
          ) : null}
          <button className="cta" type="submit">Continue</button>
        </form>
      ) : null}
      <button type="button" className="link-btn" onClick={() => { haptic(); setDeclining(true); }}>Not for me, send it back</button>
    </>
  );
}
