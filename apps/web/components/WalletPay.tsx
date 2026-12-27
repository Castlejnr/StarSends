"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errText, CLIENT_API as API } from "../lib/api";
import { haptic } from "./ui";
import { WalletLink } from "./WalletLink";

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
  const [picker, setPicker] = useState<{ id: string; name: string; icon: string; isAvailable: boolean; url: string }[] | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"list" | "link" | "copy">("list");
  const [all, setAll] = useState(false);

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

  // Our own wallet list with a search bar, like WalletConnect's: installed wallets first.
  async function openPicker() {
    haptic();
    setError("");
    try {
      const K = await kit();
      const list = await K.refreshSupportedWallets();
      setQ("");
      setView("list");
      setAll(false);
      setPicker([...list].sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable) || a.name.localeCompare(b.name)));
    } catch (e) {
      setError((e as Error)?.message ?? "Couldn't load the wallet list. Try again.");
    }
  }

  async function pay(useSaved: boolean, pickedId?: string) {
    if (!useSaved && !pickedId) return openPicker();
    haptic();
    setError("");
    setPicker(null);
    setStep("connect");
    try {
      const K = await kit();
      K.setWallet(useSaved && saved ? saved.id : pickedId!);
      const { address } = await K.fetchAddress();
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
  const matches = picker?.filter((w) => w.name.toLowerCase().includes(q.trim().toLowerCase())) ?? [];
  // Wallets you have come first; the rest wait behind "Show all" so the other ways to pay stay in view.
  const few = q.trim() || all ? matches : matches.filter((w, i) => w.isAvailable || i < 3);
  const shown = few.length ? few : matches.slice(0, 3);
  const hidden = matches.length - shown.length;
  const label = saved ? `Pay ${amount} with ${saved.name} (${short(saved.address)})` : `Pay ${amount} from a Stellar wallet`;
  return (
    <div className="wallet-pay">
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className={primary ? "cta wide" : "btn-ghost wide"} disabled={busy} aria-busy={busy} onClick={() => pay(!!saved)}>
        {step === "idle" ? label : <><span className="spin" aria-hidden /> {step === "connect" ? "Opening your wallet…" : step === "sign" ? "Check and sign in your wallet" : "Paying…"}</>}
      </button>
      {picker ? (
        <div className="sheet-back" onClick={() => setPicker(null)}>
          <div className="sheet" role="dialog" aria-label="Choose your wallet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {view === "list" ? <b>Pay {amount} from a Stellar wallet</b> : <button className="link-btn" onClick={() => setView("list")}>‹ All ways to pay</button>}
              <button className="link-btn" onClick={() => setPicker(null)}>Close</button>
            </div>
            {view === "list" ? (
              <>
                <p className="sheet-label"><b>Connect a wallet and pay</b><br />Pick your wallet. It opens so you can approve the payment.</p>
                <input className="wallet-search" type="search" placeholder="Search wallets" aria-label="Search wallets" value={q} onChange={(e) => setQ(e.target.value)} />
                <ul className="wallet-list">
                  {shown.map((w) => (
                    <li key={w.id}>
                      {w.isAvailable ? (
                        <button className="wallet-row" onClick={() => pay(false, w.id)}>
                          <img src={w.icon} alt="" width={32} height={32} />
                          <span>{w.name}</span>
                          <small>Ready</small>
                        </button>
                      ) : (
                        <a className="wallet-row" href={w.url} target="_blank" rel="noreferrer">
                          <img src={w.icon} alt="" width={32} height={32} />
                          <span>{w.name}</span>
                          <small>Get it</small>
                        </a>
                      )}
                    </li>
                  ))}
                  {hidden > 0 ? (
                    <li><button className="link-btn" onClick={() => setAll(true)}>Show all {matches.length} wallets</button></li>
                  ) : null}
                  {!shown.length ? <li style={{ color: "var(--muted)", padding: ".6rem" }}>No wallet called &ldquo;{q}&rdquo;. Pay without connecting below.</li> : null}
                </ul>
                <p className="sheet-label"><b>Or pay without connecting</b></p>
                <ul className="wallet-list">
                  <li>
                    <button className="wallet-row" onClick={() => { haptic(); setView("link"); }}>
                      <span className="row-icon" aria-hidden>▦</span>
                      <span>Scan a QR code<br /><small>Your wallet app opens with the amount and code filled in</small></span>
                      <small>›</small>
                    </button>
                  </li>
                  <li>
                    <button className="wallet-row" onClick={() => { haptic(); setView("copy"); }}>
                      <span className="row-icon" aria-hidden>⧉</span>
                      <span>Copy the address and send<br /><small>Send it yourself from any Stellar wallet</small></span>
                      <small>›</small>
                    </button>
                  </li>
                </ul>
              </>
            ) : (
              <WalletLink key={view} code={code} amount={amount} mode={view} />
            )}
          </div>
        </div>
      ) : null}
      {saved ? (
        <div className="wallet-other">
          <button className="link-btn" disabled={busy} onClick={() => pay(false)}>Use a different wallet or way to pay</button>
          <button className="link-btn" disabled={busy} onClick={forget}>Forget this wallet</button>
        </div>
      ) : (
        <p><small>Varial (formerly Freighter), xBull, LOBSTR, Albedo, Hana and more. Pays in USDC, with no card fee.</small></p>
      )}
    </div>
  );
}
