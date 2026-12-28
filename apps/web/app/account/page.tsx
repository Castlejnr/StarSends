"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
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
  autoTopup?: { below: number; add: number } | null;
  approveSends?: boolean;
}

function FaceIdApproval({ on, call, set }: { on: boolean; call: (path: string, body: object) => Promise<any>; set: (on: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function turnOn() {
    haptic(); setBusy(true); setErr("");
    try {
      const opts = await call("/api/account/passkey/options", {});
      const answer = await startRegistration({ optionsJSON: opts });
      await call("/api/account/passkey/register", answer);
      set(true);
    } catch (e) {
      setErr((e as Error)?.name === "NotAllowedError" ? "Cancelled. Tap again when you're ready." : (e as Error).message);
    }
    setBusy(false);
  }
  return (
    <div className="auto-topup">
      <div className="balance-head">
        <p className="eyebrow">Fingerprint or face approval</p>
        <span className="row-label">{on ? "On" : "Off"}</span>
      </div>
      <p><small>{on ? "Every send from your balance needs your fingerprint or face on this phone before money moves." : "Make every send from your balance need your fingerprint or face. It works with Android fingerprint, Face ID, Touch ID and Windows Hello. Your phone keeps a passkey, and StarSends checks its signature before money moves."}</small></p>
      {err ? <p className="error" role="alert">{err}</p> : null}
      {on ? (
        <button className="btn-ghost" disabled={busy} onClick={async () => { haptic(); setBusy(true); try { await call("/api/account/passkey/off", {}); set(false); } catch (e) { setErr((e as Error).message); } setBusy(false); }}>Turn off</button>
      ) : (
        <button className="cta" disabled={busy} aria-busy={busy} onClick={turnOn}>{busy ? <><span className="spin" aria-hidden /> Waiting for your phone…</> : "Turn on fingerprint or face approval"}</button>
      )}
    </div>
  );
}

function AutoTopup({ current, save }: { current: { below: number; add: number } | null; save: (b: object) => Promise<void> }) {
  const [below, setBelow] = useState(current?.below ?? 5);
  const [add, setAdd] = useState(current?.add ?? 20);
  const [busy, setBusy] = useState(false);
  const run = async (b: object) => { haptic(); setBusy(true); try { await save(b); } finally { setBusy(false); } };
  const changed = !current || current.below !== below || current.add !== add;
  return (
    <div className="auto-topup">
      <div className="balance-head">
        <p className="eyebrow">Auto top-up</p>
        <span className="row-label">{current ? "On" : "Off"}</span>
      </div>
      <p><small>When your balance runs low, StarSends adds money from your card on its own, so a send never waits.</small></p>
      <p className="row-label">When my balance drops below</p>
      <div className="chips" role="group" aria-label="When to top up">
        {[5, 10, 20].map((n) => <button key={n} type="button" className={`chip-pick ${below === n ? "on" : ""}`} aria-pressed={below === n} onClick={() => { haptic(); setBelow(n); }}>${n}</button>)}
      </div>
      <p className="row-label">Add</p>
      <div className="chips" role="group" aria-label="How much to add">
        {[20, 50, 100].map((n) => <button key={n} type="button" className={`chip-pick ${add === n ? "on" : ""}`} aria-pressed={add === n} onClick={() => { haptic(); setAdd(n); }}>${n}</button>)}
      </div>
      <div className="btn-row">
        {current ? <button className="btn-ghost" disabled={busy} onClick={() => run({ off: true })}>Turn off</button> : null}
        {changed ? <button className="cta" disabled={busy} aria-busy={busy} onClick={() => run({ below, add })}>{busy ? <><span className="spin" aria-hidden /> Saving…</> : current ? "Save" : `Turn on: add $${add} below $${below}`}</button> : null}
      </div>
      <p><small>Test network: no card is saved or charged. StarSends&apos; test money stands in for the card.</small></p>
    </div>
  );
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
  const router = useRouter();
  const [hide, setHide] = useState(false);
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState("20");

  async function call(path: string, body: object) {
    setError("");
    const r = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Web-Origin": location.origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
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
          <div className="balance-head">
            <p className="eyebrow">Balance</p>
            <button className="link-btn" onClick={() => setHide(!hide)} aria-pressed={hide}>{hide ? "Show" : "Hide"}</button>
          </div>
          <p className="big"><Money>{hide ? "$••••" : `$${acct.balanceUsd.toFixed(2)}`}</Money></p>
          {adding ? (
            <form
              className="confirm"
              onSubmit={async (e) => {
                e.preventDefault();
                haptic(); setBusy(true);
                try {
                  const d = await call("/api/account/topup", { amount: Number(amount) });
                  router.push(`/pay/${d.code}`);
                } catch (err) { setError((err as Error).message); setBusy(false); }
              }}
            >
              <p>How much do you want to add?</p>
              <div className="chips" role="group" aria-label="Amount">
                {["10", "20", "50", "100"].map((a) => (
                  <button type="button" key={a} className={`chip-pick ${amount === a ? "on" : ""}`} aria-pressed={amount === a} onClick={() => { haptic(); setAmount(a); }}>${a}</button>
                ))}
              </div>
              <label>Or type an amount<input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" required /></label>
              <div className="btn-row">
                <button type="button" className="btn-ghost" onClick={() => setAdding(false)}>Not now</button>
                <button className="cta" type="submit" disabled={busy || !(Number(amount) >= 1 && Number(amount) <= 1000)} aria-busy={busy}>{busy ? <><span className="spin" aria-hidden /> Opening…</> : `Add $${Number(amount) || 0}`}</button>
              </div>
              <p><small>You pay on the next page by bank, app, card or a Stellar wallet. Sends from your balance then take one tap in WhatsApp.</small></p>
            </form>
          ) : (
            <button className="cta" onClick={() => { haptic(); setAdding(true); }}>Add money</button>
          )}

          <FaceIdApproval on={!!acct.approveSends} call={call} set={(on) => setAcct({ ...acct, approveSends: on })} />

          <AutoTopup current={acct.autoTopup ?? null} save={async (b) => { const d = await call("/api/account/auto", b); setAcct({ ...acct, autoTopup: d.autoTopup }); }} />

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
