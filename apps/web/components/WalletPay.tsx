"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";

let kitReady = false;

/**
 * Pay from your own Stellar wallet (Varial, formerly Freighter, xBull, LOBSTR, Albedo, Hana and more)
 * through Stellar Wallets Kit. StarSends builds the exact payment, the wallet shows it and signs it,
 * and the bot checks it before sending it and locking the money in the guarantee contract.
 */
export function WalletPay({ code, amount, primary }: { code: string; amount: string; primary?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "connect" | "sign" | "send">("idle");
  const [error, setError] = useState("");

  async function post(path: string, body: object) {
    const r = await fetch(`${API}/api/transfers/${code}/wallet/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error ?? "That didn't go through. Try again.");
    return d;
  }

  async function pay() {
    haptic();
    setError("");
    setStep("connect");
    try {
      const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
        import("@creit.tech/stellar-wallets-kit/sdk"),
        import("@creit.tech/stellar-wallets-kit/modules/utils"),
        import("@creit.tech/stellar-wallets-kit/types"),
      ]);
      if (!kitReady) {
        StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET, authModal: { showInstallLabel: true } });
        kitReady = true;
      }
      const { address } = await StellarWalletsKit.authModal();
      const { xdr, networkPassphrase } = await post("build", { account: address });
      setStep("sign");
      const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase, address });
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

  const busy = step !== "idle";
  return (
    <div className="wallet-pay">
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className={primary ? "cta wide" : "btn-ghost wide"} disabled={busy} aria-busy={busy} onClick={pay}>
        {step === "idle" ? `Pay ${amount} from a Stellar wallet` : <><span className="spin" aria-hidden /> {step === "connect" ? "Opening your wallet…" : step === "sign" ? "Check and sign in your wallet" : "Paying…"}</>}
      </button>
      <p><small>Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and more. Pays in USDC, with no card fee.</small></p>
    </div>
  );
}
