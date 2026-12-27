"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { errText, CLIENT_API as API } from "../lib/api";
import { CopyButton, haptic } from "./ui";

/**
 * Stellar's standard pay link (SEP-7): a wallet app opens with the amount, the account and the memo
 * already filled in. On a computer, scan the QR with a phone wallet. StarSends spots the payment by its memo.
 */
export function WalletLink({ code, amount }: { code: string; amount: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [uri, setUri] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");

  async function show() {
    haptic();
    setOpen(true);
    if (uri) return;
    try {
      const r = await fetch(`${API}/api/transfers/${code}/wallet/link`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.uri) throw new Error(errText(d.error) ?? "Couldn't make the wallet link. Try again.");
      setUri(d.uri);
      setQr(await QRCode.toDataURL(d.uri, { margin: 1, width: 240 }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Waits for the payment, then moves to the live tracker.
  useEffect(() => {
    if (!uri) return;
    const id = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/transfers/${code}`, { cache: "no-store" });
        const t = await r.json();
        if (t.status && t.status !== "awaiting_payment") { haptic(); router.push(`/r/${code}`); }
      } catch {}
    }, 3000);
    return () => clearInterval(id);
  }, [uri, code, router]);

  if (!open) return <button className="link-btn center" onClick={show}>Or pay {amount} with a wallet link or QR</button>;
  return (
    <div className="wallet-link card">
      {error ? <p className="error" role="alert">{error}</p> : null}
      {qr ? <img src={qr} width={200} height={200} alt={`QR code to pay ${amount} from a Stellar wallet`} /> : !error ? <div className="skel qr-skel" aria-hidden /> : null}
      <p>Scan with a Stellar wallet on your phone, or open it in a wallet app here. The amount and code are filled in.</p>
      {uri ? (
        <div className="btn-row">
          <a className="cta" href={uri} onClick={() => haptic()}>Open in wallet app</a>
          <CopyButton value={uri} label="Copy link" />
        </div>
      ) : null}
      <p><small>{uri ? "Waiting for your payment. This page moves on by itself." : "Making your link…"}</small></p>
    </div>
  );
}
