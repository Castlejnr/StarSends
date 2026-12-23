"use client";

import { useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "";

type Step = "phone" | "code" | "account";
interface AccountView {
  publicKey: string;
  balanceUsd: number;
  selfCustody: boolean;
}

export default function Account() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [acct, setAcct] = useState<AccountView | null>(null);
  const [secret, setSecret] = useState<{ phrase: string; secretKey: string } | null>(null);
  const [error, setError] = useState("");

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
      <h1><span>★</span> My account</h1>
      {error ? <p className="error">{error}</p> : null}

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
          <p>Enter your WhatsApp number. The StarSends bot will message you a code.</p>
          <label>WhatsApp number<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2348012345678" required inputMode="tel" /></label>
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
          <p>Check WhatsApp for your StarSends code.</p>
          <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" /></label>
          <button className="cta" type="submit">Open my account</button>
        </form>
      )}

      {step === "account" && acct && (
        <div className="steps">
          <div className="step"><b>Balance:</b> ${acct.balanceUsd.toFixed(2)}</div>
          <div className="step">
            <b>Your Stellar address</b>
            <p className="mono">{acct.publicKey}</p>
            <small>Your StarSends account is a normal Stellar account. You can use it in any Stellar wallet.</small>
          </div>

          <div className="step">
            <b>Use your money in another Stellar wallet</b>
            <p>Your recovery phrase opens this account in Freighter or any wallet that supports Stellar's standard 12-word phrase. Anyone who sees it can take your money, so never share it.</p>
            {secret ? (
              <>
                <p className="mono">{secret.phrase}</p>
                <small>Secret key (for wallets that ask for one):</small>
                <p className="mono">{secret.secretKey}</p>
              </>
            ) : (
              <button
                className="cta"
                onClick={async () => {
                  if (!confirm("Show your recovery phrase? Make sure no one can see your screen.")) return;
                  try {
                    setSecret(await call("/api/account/reveal", {}));
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              >
                Show my recovery phrase
              </button>
            )}
          </div>

          {secret && !acct.selfCustody ? (
            <div className="step">
              <b>Take full control</b>
              <p>Once you've saved your phrase somewhere safe, StarSends can delete its copy. After that, only you can move this money, using your own wallet.</p>
              <button
                className="cta"
                onClick={async () => {
                  if (!confirm("Delete StarSends' copy of your key? Only you will be able to move this money. This can't be undone.")) return;
                  try {
                    await call("/api/account/take-control", {});
                    setAcct({ ...acct, selfCustody: true });
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              >
                I've saved it, delete your copy
              </button>
            </div>
          ) : null}
          {acct.selfCustody ? <div className="step"><b>You have full control.</b> StarSends no longer holds a copy of your key.</div> : null}
        </div>
      )}
      <p><small>Test network: balances are test dollars. No real money moves.</small></p>
    </main>
  );
}
