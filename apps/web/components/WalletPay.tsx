"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errText, CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";

let kitReady = false;
const KEY = "starsends.wallet";
type Saved = { id: string; name: string; address: string };
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

async function kit() {
  const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
    import("@creit.tech/stellar-wallets-kit/sdk"),
    import("@creit.tech/stellar-wallets-kit/modules/utils"),
    import("@creit.tech/stellar-wallets-kit/types"),
  ]);
  if (!kitReady) {
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET, authModal: { showInstallLabel: true } });
    kitReady = true;
  }
  return StellarWalletsKit;
}

/**
 * Pay from your own Stellar wallet (Varial, formerly Freighter, xBull, LOBSTR, Albedo, Hana and more)
 * through Stellar Wallets Kit. StarSends builds the exact payment, the wallet shows it and signs it,
 * and the bot checks it before sending it and locking the money in the guarantee contract.
 * The wallet used last time is offered first, with one tap to use a different one or forget it.
 */
export function WalletPay({ code, amount, primary }: { code: string; amount: string; primary?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "connect" | "sign" | "send">("idle");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.id && s?.address) setSaved(s);
    } catch {}
  }, []);

  async function post(path: string, body: object) {
    const r = await fetch(`${API}/api/transfers/${code}/wallet/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(errText(d.error) ?? "That didn't go through. Try again.");
    return d;
  }

  async function pay(useSaved: boolean) {
    haptic();
    setError("");
    setStep("connect");
    try {
      const K = await kit();
      let address: string;
      if (useSaved && saved) {
        K.setWallet(saved.id);
        ({ address } = await K.fetchAddress());
      } else {
        ({ address } = await K.authModal());
      }
      try {
        const m = K.selectedModule;
        const next = { id: m.productId, name: m.productName, address };
        localStorage.setItem(KEY, JSON.stringify(next));
        setSaved(next);
      } catch {}
      const { xdr, networkPassphrase } = await post("build", { account: address });
      setStep("sign");
      const { signedTxXdr } = await K.signTransaction(xdr, { networkPassphrase, address });
      setStep("send");
      await post("submit", { xdr: signedTxXdr });
      haptic();
      router.push(`/r/${code}`);
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      setError(/closed|reject|denied|cancel/i.test(msg) ? "Nothing was paid. You closed the wallet." : msg);
      setStep("idle");
    }
  }

  function forget() {
    haptic();
    localStorage.removeItem(KEY);
    setSaved(null);
    kit().then((K) => K.disconnect()).catch(() => undefined);
  }

  const busy = step !== "idle";
  const label = saved ? `Pay ${amount} with ${saved.name} (${short(saved.address)})` : `Pay ${amount} from a Stellar wallet`;
  return (
    <div className="wallet-pay">
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className={primary ? "cta wide" : "btn-ghost wide"} disabled={busy} aria-busy={busy} onClick={() => pay(!!saved)}>
        {step === "idle" ? label : <><span className="spin" aria-hidden /> {step === "connect" ? "Opening your wallet…" : step === "sign" ? "Check and sign in your wallet" : "Paying…"}</>}
      </button>
      {saved ? (
        <div className="wallet-other">
          <button className="link-btn" disabled={busy} onClick={() => pay(false)}>Use a different wallet</button>
          <button className="link-btn" disabled={busy} onClick={forget}>Forget this wallet</button>
        </div>
      ) : (
        <p><small>Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and more. Pays in USDC, with no card fee.</small></p>
      )}
    </div>
  );
}
