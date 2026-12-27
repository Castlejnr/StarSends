"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { errText, CLIENT_API as API } from "../lib/api";
import { CopyButton, haptic } from "./ui";

type Link = { uri: string; destination: string; memo: string; amount: string; asset: string; issuer: string };

/**
 * Two more ways to pay from any Stellar wallet, both spotted by the payment's memo:
 * Stellar's standard pay link (SEP-7) with a QR, or copying the address and sending it yourself.
 */
export function WalletLink({ code, amount }: { code: string; amount: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "link" | "copy">("");
  const [link, setLink] = useState<Link | null>(null);
  const [qr, setQr] = useState("");
  const [addrQr, setAddrQr] = useState("");
  const [error, setError] = useState("");

  async function show(m: "link" | "copy") {
    haptic();
    setMode(m);
    if (link) return;
    try {
      const r = await fetch(`${API}/api/transfers/${code}/wallet/link`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.uri) throw new Error(errText(d.error) ?? "Couldn't get the payment details. Try again.");
      const p = new URL(d.uri.replace("web+stellar:", "https://x/")).searchParams;
      setLink({ uri: d.uri, destination: d.destination, memo: d.memo, amount: p.get("amount") ?? "", asset: p.get("asset_code") ?? "USDC", issuer: p.get("asset_issuer") ?? "" });
      setQr(await QRCode.toDataURL(d.uri, { margin: 1, width: 240 }));
      // A plain address QR: every Stellar wallet can scan it, even ones that don't read pay links.
      setAddrQr(await QRCode.toDataURL(d.destination, { margin: 1, width: 240 }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Waits for the payment, then moves to the live tracker.
  useEffect(() => {
    if (!link) return;
    const id = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/transfers/${code}`, { cache: "no-store" });
        const t = await r.json();
        if (t.status && t.status !== "awaiting_payment") { haptic(); router.push(`/r/${code}`); }
      } catch {}
    }, 3000);
    return () => clearInterval(id);
  }, [link, code, router]);

  const waiting = <p><small>{link ? "Waiting for your payment. This page moves on by itself once it lands." : "Getting your payment details…"}</small></p>;

  return (
    <>
      <div className="wallet-other">
        <button className="link-btn" aria-pressed={mode === "link"} onClick={() => show("link")}>Wallet link or QR</button>
        <button className="link-btn" aria-pressed={mode === "copy"} onClick={() => show("copy")}>Copy the address and send</button>
      </div>
      {mode ? (
        <div className="wallet-link card">
          {error ? <p className="error" role="alert">{error}</p> : null}
          {mode === "link" ? (
            <>
              {qr ? <img src={qr} width={200} height={200} alt={`QR code to pay ${amount} from a Stellar wallet`} /> : !error ? <div className="skel qr-skel" aria-hidden /> : null}
              <p>Scan with a Stellar wallet on your phone, or open it in a wallet app here. The amount and code are filled in.</p>
              {link ? (
                <div className="btn-row">
                  <a className="cta" href={link.uri} onClick={() => haptic()}>Open in wallet app</a>
                  <CopyButton value={link.uri} label="Copy link" />
                </div>
              ) : null}
            </>
          ) : link ? (
            <>
              <p><b>Send it yourself from any Stellar wallet</b></p>
              {addrQr ? <img src={addrQr} width={180} height={180} alt="QR code of the address to pay" /> : null}
              <p><small>Scan this with your wallet to fill in the address, or copy it below. Network: Stellar (test network).</small></p>
              <ol className="copy-steps">
                <li>
                  In your wallet, tap Send and choose <b>{link.asset}</b>. It must be this {link.asset}:
                  <div className="copy-line"><code>{link.issuer.slice(0, 6)}…{link.issuer.slice(-6)}</code><CopyButton value={link.issuer} label="Copy issuer" /></div>
                </li>
                <li>
                  Send to this address:
                  <div className="copy-line"><code>{link.destination}</code><CopyButton value={link.destination} label="Copy address" /></div>
                </li>
                <li>
                  Send exactly <b>{link.amount} {link.asset}</b>.
                  <div className="copy-line"><CopyButton value={link.amount} label="Copy amount" /></div>
                </li>
                <li>
                  Add this memo, as text. Without it StarSends can&apos;t tell the payment is yours.
                  <div className="copy-line"><code>{link.memo}</code><CopyButton value={link.memo} label="Copy memo" /></div>
                </li>
              </ol>
              <div className="copy-line" style={{ justifyContent: "center" }}>
                <CopyButton value={`Network: Stellar\nAsset: ${link.asset} (issuer ${link.issuer})\nAddress: ${link.destination}\nAmount: ${link.amount}\nMemo (text): ${link.memo}`} label="Copy all details" />
              </div>
              <p><small>Stellar test network: use a test wallet with test {link.asset}. Your wallet charges a network fee of less than a cent.</small></p>
            </>
          ) : !error ? <div className="skel skel-card" aria-hidden /> : null}
          {waiting}
        </div>
      ) : null}
    </>
  );
}
