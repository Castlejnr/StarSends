"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { errText, CLIENT_API as API } from "../lib/api";
import { CopyButton, haptic } from "./ui";
import { PayButton } from "./PayButton";

type Quote = { iso: string; country: string; flag: string; currency: string; amount: number };
type Local = { code: string; amountUsd: number; sender: string | null; quotes: Quote[]; reference: string; account: { number: string; clabe: string; cvu: string; alias: string; pix: string; name: string } };
type Method = { id: string; title: string; sub: string; kind: "transfer" | "ussd" | "pix" | "push" | "card"; field?: "number" | "clabe" | "cvu"; app?: string };

// Every way people in each country usually pay, from their bank or money app. Cards go through the card partner.
const CARD = (who: string): Method => ({ id: "card", title: "Debit or credit card", sub: who, kind: "card" });
const METHODS: Record<string, Method[]> = {
  NG: [
    { id: "transfer", title: "Bank transfer", sub: "From any Nigerian bank app", kind: "transfer", field: "number" },
    { id: "apps", title: "OPay, PalmPay, Moniepoint or Kuda", sub: "Transfer to bank account in your app", kind: "transfer", field: "number" },
    { id: "ussd", title: "USSD", sub: "No internet needed, dial your bank's code", kind: "ussd", field: "number" },
    CARD("Verve, Visa or Mastercard, including OPay, PalmPay and Kuda cards"),
  ],
  BR: [
    { id: "pix", title: "Pix", sub: "Scan the QR or paste the Pix code in your bank app", kind: "pix" },
    CARD("Visa, Mastercard or Elo"),
  ],
  MX: [
    { id: "spei", title: "SPEI transfer", sub: "From any Mexican bank app, with the CLABE", kind: "transfer", field: "clabe" },
    CARD("Visa, Mastercard or Carnet"),
  ],
  CO: [
    { id: "pse", title: "PSE", sub: "Pay from your bank's online banking", kind: "push", app: "your bank" },
    { id: "nequi", title: "Nequi", sub: "Approve the payment in your Nequi app", kind: "push", app: "Nequi" },
    CARD("Visa, Mastercard or Bancolombia cards"),
  ],
  AR: [
    { id: "cvu", title: "Mercado Pago or any bank app", sub: "Transfer to the CVU or alias", kind: "transfer", field: "cvu" },
    CARD("Visa, Mastercard or debit cards"),
  ],
  EC: [
    { id: "transfer", title: "Bank transfer", sub: "From any Ecuadorian bank app, in dollars", kind: "transfer", field: "number" },
    CARD("Visa or Mastercard"),
  ],
  SV: [
    { id: "transfer", title: "Bank transfer", sub: "From any Salvadoran bank app, in dollars", kind: "transfer", field: "number" },
    CARD("Visa or Mastercard"),
  ],
};

const fmt = (q: Quote) => new Intl.NumberFormat("en", { style: "currency", currency: q.currency, currencyDisplay: q.currency === "NGN" ? "narrowSymbol" : "symbol", maximumFractionDigits: q.currency === "USD" || q.currency === "BRL" || q.currency === "MXN" ? 2 : 0 }).format(q.amount);

/**
 * Pay by bank, app or card, in each country's own way. Test network: no partner moves real local money,
 * so the bank's side is simulated and StarSends' test dollars arrive on Stellar once you say you've paid.
 * On mainnet the same step becomes a deposit at a licensed Stellar anchor (for example Cowrie for Nigeria).
 */
export function LocalPay({ code, amount, ghost }: { code: string; amount: string; ghost?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Local | null>(null);
  const [iso, setIso] = useState("NG");
  const [method, setMethod] = useState<Method | null>(null);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function show() {
    haptic();
    setOpen(true);
    setMethod(null);
    setError("");
    if (data) return;
    try {
      const r = await fetch(`${API}/api/transfers/${code}/local`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(errText(d.error) ?? "Couldn't load the ways to pay. Try again.");
      setData(d);
      if (d.sender) setIso(d.sender);
      setQr(await QRCode.toDataURL(d.account.pix, { margin: 1, width: 220 }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function paid() {
    if (!method || !data) return;
    haptic();
    setBusy(true);
    setError("");
    try {
      const q = data.quotes.find((x) => x.iso === iso)!;
      const r = await fetch(`${API}/api/transfers/${code}/local/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method: method.title, country: q.country }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(errText(d.error) ?? "That didn't go through. Try again.");
      haptic();
      router.push(`/r/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  useEffect(() => { setMethod(null); }, [iso]);

  const q = data?.quotes.find((x) => x.iso === iso);
  const value = (f?: Method["field"]) => (f === "clabe" ? data!.account.clabe : f === "cvu" ? data!.account.cvu : data!.account.number);

  return (
    <>
      <button className={ghost ? "btn-ghost wide" : "cta wide"} onClick={show}>Pay {amount} by bank, app or card</button>
      {open ? (
        <div className="sheet-back" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-label="Pay by bank, app or card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              {method ? <button className="link-btn" onClick={() => setMethod(null)}>‹ All ways to pay</button> : <b>Pay by bank, app or card</b>}
              <button className="link-btn" onClick={() => setOpen(false)}>Close</button>
            </div>
            {error ? <p className="error" role="alert">{error}</p> : null}
            {!data ? (!error ? <div className="skel skel-card" aria-hidden /> : null) : !method ? (
              <>
                <p className="sheet-label"><b>Where are you paying from?</b></p>
                <div className="chips" role="radiogroup" aria-label="Country">
                  {data.quotes.map((c) => (
                    <button key={c.iso} role="radio" aria-checked={iso === c.iso} className={`chip ${iso === c.iso ? "on" : ""}`} onClick={() => { haptic(); setIso(c.iso); }}>
                      {c.flag} {c.country}
                    </button>
                  ))}
                </div>
                {q ? <p>You pay <b>{fmt(q)}</b>{q.currency !== "USD" ? <> (about {amount})</> : null}.</p> : null}
                <ul className="wallet-list">
                  {(METHODS[iso] ?? []).map((m) => (
                    <li key={m.id}>
                      <button className="wallet-row" onClick={() => { haptic(); setMethod(m); }}>
                        <span>{m.title}<br /><small>{m.sub}</small></span>
                        <small>›</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : method.kind === "card" ? (
              <>
                <p><b>{method.title}</b><br /><small>{method.sub}</small></p>
                <p>The card partner opens in a new tab and this page tracks your payment. On sends under $20, StarSends pays the card partner&apos;s fee.</p>
                <PayButton code={code} label={`Pay ${amount} by card`} />
              </>
            ) : (
              <>
                <p><b>{method.title}</b>: send <b>{q ? fmt(q) : amount}</b></p>
                {method.kind === "pix" ? (
                  <>
                    {qr ? <img src={qr} width={180} height={180} alt="Test Pix QR code" style={{ display: "block", margin: "0 auto .6rem", background: "#fff", padding: 6, borderRadius: 12 }} /> : null}
                    <ol className="copy-steps">
                      <li>Open your bank app and choose Pix, then Pay with QR or Pix Copia e Cola.</li>
                      <li>Scan the QR, or paste this code:<div className="copy-line"><code>{data.account.pix}</code><CopyButton value={data.account.pix} label="Copy Pix code" /></div></li>
                      <li>Check the amount is {q ? fmt(q) : amount} and confirm.</li>
                    </ol>
                  </>
                ) : method.kind === "push" ? (
                  <ol className="copy-steps">
                    <li>{method.id === "nequi" ? "We send a payment request to your Nequi app." : "Choose your bank and sign in to its online banking."}</li>
                    <li>Check the amount is {q ? fmt(q) : amount} and approve it in {method.app}.</li>
                  </ol>
                ) : (
                  <ol className="copy-steps">
                    {method.kind === "ussd" ? <li>Dial your bank&apos;s transfer code (it&apos;s in your bank app or on your card) and choose transfer to account.</li> : <li>Open {method.id === "apps" ? "OPay, PalmPay, Moniepoint or Kuda" : "your bank app"} and choose transfer to a bank account.</li>}
                    <li>{method.field === "clabe" ? "CLABE" : method.field === "cvu" ? "CVU" : "Account number"}:<div className="copy-line"><code>{value(method.field)}</code><CopyButton value={value(method.field)} label="Copy" /></div></li>
                    {method.field === "cvu" ? <li>Or use the alias:<div className="copy-line"><code>{data.account.alias}</code><CopyButton value={data.account.alias} label="Copy alias" /></div></li> : null}
                    <li>Account name: {data.account.name}</li>
                    <li>Amount: <b>{q ? fmt(q) : amount}</b><div className="copy-line"><CopyButton value={q ? String(q.amount) : amount} label="Copy amount" /></div></li>
                    <li>Reference or narration:<div className="copy-line"><code>{data.reference}</code><CopyButton value={data.reference} label="Copy reference" /></div></li>
                  </ol>
                )}
                <p className="error" style={{ color: "var(--muted)" }}><small>Test network: these are test details that no real bank accepts. Don&apos;t send real money. Tap the button below and StarSends acts as the bank.</small></p>
                <button className="cta wide" disabled={busy} aria-busy={busy} onClick={paid}>
                  {busy ? <><span className="spin" aria-hidden /> Checking with the bank…</> : method.kind === "push" ? `Approve in ${method.app} (test)` : "I've sent it"}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
