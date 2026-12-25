"use client";

import { useState } from "react";
import { CopyButton, haptic, Money } from "../../components/ui";
import { DefaultPayout } from "../../components/DefaultPayout";

const API = process.env.NEXT_PUBLIC_API_URL_PREVIEW || process.env.NEXT_PUBLIC_API_URL ? "/bot" : "";

type Step = "phone" | "code" | "account";
interface AccountView {
  publicKey: string;
  balanceUsd: number;
  selfCustody: boolean;
  stellarAddresses?: string[];
  defaultPayout?: { method: string; label: string } | null;
}

export default function Account() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [acct, setAcct] = useState<AccountView | null>(null);
  const [secret, setSecret] = useState<{ phrase: string; secretKey: string } | null>(null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState<null | "reveal" | "control">(null);
  const [busy, setBusy] = useState(false);

  async function call(path: string, body: object) {
    setError("");
    const r = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
    return data;
  }

  return (
    <main>
      <h1>Account</h1>
      {error ? <p className="error" role="alert">{error}</p> : null}

      {step === "phone" && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await call("/api/login/start", { phone });
              setStep("code");
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <p>StarSends will message you a code on WhatsApp.</p>
          <label>WhatsApp number<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Number with country code" required inputMode="tel" /></label>
          <button className="cta" type="submit">Send me a code</button>
        </form>
      )}

      {step === "code" && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const d = await call("/api/login/verify", { phone, code });
              setToken(d.token);
              setAcct(d.account);
              setStep("account");
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <p>Enter the code StarSends sent you.</p>
          <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" /></label>
          <button className="cta" type="submit">Open my account</button>
        </form>
      )}

      {step === "account" && acct && (
        <>
          <p className="eyebrow">Balance</p>
          <p className="big"><Money>${acct.balanceUsd.toFixed(2)}</Money></p>

          <DefaultPayout current={acct.defaultPayout ?? null} save={async (b) => { const d = await call("/api/account/default", b); setAcct({ ...acct, defaultPayout: d.defaultPayout }); }} />

          <p className="eyebrow">Stellar address</p>
          <div className="copyline">
            <span className="mono-inline" style={{ flex: 1, wordBreak: "break-all" }}>{acct.publicKey}</span>
            <CopyButton value={acct.publicKey} />
          </div>
          <p><small>A normal Stellar account. It works in any Stellar wallet.</small></p>

          <p className="eyebrow">Easy Stellar address</p>
          {acct.stellarAddresses?.length ? (
            <>
              {acct.stellarAddresses.map((a) => (
                <div className="copyline" key={a}>
                  <span className="mono-inline" style={{ flex: 1, wordBreak: "break-all" }}>{a}</span>
                  <CopyButton value={a} />
                </div>
              ))}
              <p><small>LOBSTR, Vesseo, Varial (formerly Freighter), xBull and other Stellar wallets can send you dollars here. The bot tells you on WhatsApp when it lands.</small></p>
            </>
          ) : (
            <p><small>Get one made from your number or WhatsApp username: type <span className="code-inline">my address</span> to the bot.</small></p>
          )}

          <h2>Use another wallet</h2>
          {secret ? (
            <>
              <p className="eyebrow">Recovery phrase</p>
              <div className="copyline"><span className="mono-inline" style={{ flex: 1 }}>{secret.phrase}</span><CopyButton value={secret.phrase} /></div>
              <p className="eyebrow">Secret key</p>
              <div className="copyline"><span className="mono-inline" style={{ flex: 1, wordBreak: "break-all" }}>{secret.secretKey}</span><CopyButton value={secret.secretKey} /></div>
              <p><small>Anyone with these can move your money. Never share them.</small></p>
            </>
          ) : ask === "reveal" ? (
            <div className="confirm">
              <p>Make sure no one can see your screen.</p>
              <div className="btn-row">
                <button className="btn-ghost" onClick={() => setAsk(null)}>Not now</button>
                <button className="cta" disabled={busy} aria-busy={busy} onClick={async () => {
                  haptic(); setBusy(true);
                  try { setSecret(await call("/api/account/reveal", {})); setAsk(null); } catch (err) { setError((err as Error).message); }
                  setBusy(false);
                }}>{busy ? <><span className="spin" aria-hidden /> Opening…</> : "Show it"}</button>
              </div>
            </div>
          ) : (
            <>
              <p>Your 12-word phrase opens this account in Freighter or any Stellar wallet.</p>
              <button className="cta" onClick={() => { haptic(); setAsk("reveal"); }}>Show recovery phrase</button>
            </>
          )}

          {secret && !acct.selfCustody ? (
            <>
              <h2>Take full control</h2>
              {ask === "control" ? (
                <div className="confirm">
                  <p>StarSends deletes its copy of your key. Only you can move this money after that. This can't be undone.</p>
                  <div className="btn-row">
                    <button className="btn-ghost" onClick={() => setAsk(null)}>Not now</button>
                    <button className="cta danger" disabled={busy} aria-busy={busy} onClick={async () => {
                      haptic(); setBusy(true);
                      try { await call("/api/account/take-control", {}); setAcct({ ...acct, selfCustody: true }); setAsk(null); } catch (err) { setError((err as Error).message); }
                      setBusy(false);
                    }}>{busy ? <><span className="spin" aria-hidden /> Deleting…</> : "Delete your copy"}</button>
                  </div>
                </div>
              ) : (
                <>
                  <p>Once your phrase is saved somewhere safe, StarSends can delete its copy.</p>
                  <button className="btn-ghost" onClick={() => { haptic(); setAsk("control"); }}>I've saved it</button>
                </>
              )}
            </>
          ) : null}
          {acct.selfCustody ? <p><b>You have full control.</b> StarSends no longer holds your key.</p> : null}
        </>
      )}
      <p><small>Test network. Balances are test dollars.</small></p>
    </main>
  );
}
