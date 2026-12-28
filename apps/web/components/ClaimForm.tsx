"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errText, CLIENT_API as API } from "../lib/api";
import { haptic, Money } from "./ui";
import { BANKS, CLABE_BANKS, readyToCheck } from "../lib/banks";

type Method = "bank" | "keep" | "wallet";

type Check = { state: "idle" } | { state: "checking" } | { state: "found"; name: string; bank: string; via: string } | { state: "error"; error: string };

export function ClaimForm({ code, k, amount, gets, usdc, currency }: { code: string; k: string; amount: string; gets: string | null; usdc: string; currency: string }) {
  const router = useRouter();
  const [method, setMethod] = useState<Method | null>(null);
  const [form, setForm] = useState({ account: "", provider: "", name: "" });
  const [wallet, setWallet] = useState({ address: "", memo: "" });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [declining, setDeclining] = useState(false);
  const [remember, setRemember] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const bankInfo = BANKS[currency] ?? BANKS.USD;

  // The name check: once the bank and a full number are in, ask for the name on the account, like banking apps do.
  useEffect(() => {
    const clabeBank = currency === "MXN" ? CLABE_BANKS[form.account.replace(/\D/g, "").slice(0, 3)] : undefined;
    if (clabeBank && form.provider !== clabeBank) { setForm((f) => ({ ...f, provider: clabeBank })); return; }
    if (method !== "bank" || !form.provider || !readyToCheck(currency, form.account)) { setCheck({ state: "idle" }); return; }
    setCheck({ state: "checking" });
    let live = true;
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`${API}/api/transfers/${code}/name-check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k, account: form.account, provider: form.provider }) });
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) return setCheck({ state: "error", error: errText(d.error) ?? "Couldn't check the name. Try again." });
        haptic();
        setForm((f) => ({ ...f, name: d.name }));
        setCheck({ state: "found", name: d.name, bank: d.bank, via: d.via });
      } catch {
        if (live) setCheck({ state: "error", error: "Couldn't check the name. Try again." });
      }
    }, 350);
    return () => { live = false; clearTimeout(id); };
  }, [method, form.provider, form.account, currency, code, k]);

  async function decline() {
    haptic();
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`${API}/api/transfers/${code}/decline`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(errText(d.error) ?? "That didn't go through. Try again.");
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
        body: JSON.stringify({ method, k, remember, ...(method === "bank" ? form : method === "wallet" ? wallet : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(errText(d.error) ?? "That didn't go through. Try again.");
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
        <p className="big"><Money>{method === "bank" && gets ? gets : method === "wallet" ? usdc : amount}</Money></p>
        <ul className="facts">
          {method === "bank" ? (
            <>
              <li>To {form.provider}</li>
              <li>Account <span className="mono-inline">{form.account}</span></li>
              <li>Name {form.name}</li>
            </>
          ) : method === "wallet" ? (
            <>
              <li>As USDC to your Stellar wallet</li>
              <li>Address <span className="mono-inline" style={{ wordBreak: "break-all" }}>{wallet.address}</span></li>
              {wallet.memo ? <li>Memo <span className="mono-inline">{wallet.memo}</span></li> : null}
            </>
          ) : (
            <li>Kept as dollars in StarSends</li>
          )}
          {remember ? <li>Money sent to you later goes here on its own</li> : null}
        </ul>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="btn-row">
          <button className="btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>Back</button>
          <button className="cta" disabled={busy} aria-busy={busy} onClick={send}>
            {busy ? <><span className="spin" aria-hidden /> Sending…</> : method === "bank" ? "Send to my account" : method === "wallet" ? "Send to my wallet" : "Keep it"}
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
        <button type="button" role="radio" aria-checked={method === "wallet"} className={`choice-row ${method === "wallet" ? "on" : ""}`} onClick={() => { haptic(); setMethod("wallet"); }}>
          <b>My own Stellar wallet</b>
          <small><Money>{usdc}</Money> as USDC to LOBSTR, Vesseo, Beans, Varial, xBull or an exchange</small>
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
              <label>Bank or mobile money
                <select value={form.provider} onChange={(e) => { haptic(); setForm({ ...form, provider: e.target.value, name: "" }); }} required>
                  <option value="" disabled>Pick your bank</option>
                  {bankInfo.banks.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
              <label>{bankInfo.label}
                <input value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value, name: "" })} required inputMode={bankInfo.alias ? "text" : "numeric"} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={bankInfo.hint} />
              </label>
              <div className="name-check" aria-live="polite">
                {check.state === "checking" ? <p className="name-checking"><span className="spin" aria-hidden /> Checking the name on this account…</p>
                  : check.state === "found" ? <p className="name-found"><span aria-hidden>✓</span> <b>{check.name}</b><small>Is this you? If it isn&apos;t, check the number and bank.</small></p>
                  : check.state === "error" ? <p className="name-error" role="alert">{check.error}</p>
                  : <p className="field-hint">Pick the bank and type the number. We&apos;ll show the name on the account so you know it&apos;s right.</p>}
                {check.state === "found" ? <small className="field-hint">Test network: the name check is simulated. On the live network it uses {check.via}.</small> : null}
              </div>
            </>
          ) : method === "wallet" ? (
            <>
              <label>Stellar address
                <input value={wallet.address} onChange={(e) => setWallet({ ...wallet, address: e.target.value.trim() })} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="G… or name*lobstr.co" />
                <small className="field-hint">Your wallet needs USDC added. Copy the address from its Receive screen.</small>
              </label>
              <label>Memo, only if your wallet or exchange gave you one
                <input value={wallet.memo} onChange={(e) => setWallet({ ...wallet, memo: e.target.value.trim() })} autoComplete="off" autoCapitalize="none" spellCheck={false} />
              </label>
            </>
          ) : null}
          <label className="check-row">
            <input type="checkbox" checked={remember} onChange={(e) => { haptic(); setRemember(e.target.checked); }} />
            <span>Optional: send money here from now on<small>Leave it unticked and you pick where each payment goes. You can change this anytime in your account or by typing <span className="code-inline">my default</span>.</small></span>
          </label>
          <button className="cta" type="submit" disabled={method === "bank" && check.state !== "found"}>Continue</button>
        </form>
      ) : null}
      <button type="button" className="link-btn" onClick={() => { haptic(); setDeclining(true); }}>Not for me, send it back</button>
    </>
  );
}
