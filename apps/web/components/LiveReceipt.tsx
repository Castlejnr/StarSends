"use client";
import { useEffect, useState } from "react";
import { CLIENT_API as API, TransferView, local, money } from "../lib/api";
import { CopyButton, Icons, Money, Row } from "./ui";

const EXPERT = "https://stellar.expert/explorer/testnet";
const FINAL: TransferView["status"][] = ["delivered", "refunded", "cancelled"];
const short = (s: string, a = 6, b = 6) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);

function steps(t: TransferView) {
  const order = ["awaiting_payment", "funded", "claimed", "delivered"] as const;
  const at = order.indexOf(t.status as (typeof order)[number]);
  const hasAccept = t.txHashes.some((h) => /accept/i.test(h.label));
  const list = [
    { label: "Paid", done: at >= 1 },
    { label: "Locked in guarantee contract", done: at >= 1 },
    { label: "Partner accepted", done: at >= 3 || hasAccept },
    { label: t.payout?.method === "keep" ? "Kept as dollars" : "Delivered", done: at >= 3 },
  ];
  const current = list.findIndex((s) => !s.done);
  return list.map((s, i) => ({ ...s, active: i === current }));
}

export function LiveReceipt({ initial }: { initial: TransferView }) {
  const [t, setT] = useState(initial);
  const final = FINAL.includes(t.status);

  useEffect(() => {
    if (final || !API) return;
    const id = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/transfers/${encodeURIComponent(t.code)}`, { cache: "no-store" });
        if (r.ok) setT((await r.json()) as TransferView);
      } catch {}
    }, 3000);
    return () => clearInterval(id);
  }, [final, t.code]);

  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  const exception = t.status === "refunded" ? "Refunded" : t.status === "cancelled" ? "Cancelled" : t.error ? "Problem" : null;

  return (
    <>
      <div className="receipt-head">
        <p className="eyebrow">{t.fromMasked} to {t.toMasked}</p>
        {exception ? <span className={`badge ${t.error && !["refunded", "cancelled"].includes(t.status) ? "bad" : "warn"}`}>{exception}</span> : null}
      </div>
      <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
      {gets && t.payout?.method !== "keep" ? <p>About <Money>{gets}</Money> to the receiver.</p> : null}
      {t.error ? <p className="error" role="alert">{t.error}</p> : null}

      {t.status === "refunded" || t.status === "cancelled" ? (
        <p>{t.status === "refunded" ? "The money went back to the sender." : "This send was cancelled before payment."}</p>
      ) : (
        <ol className="progress" aria-live="polite">
          {steps(t).map((s) => (
            <li key={s.label} className={s.done ? "done" : s.active ? "now" : ""}>
              <span className="dot" aria-hidden>{s.done ? Icons.check : null}</span>
              <span>{s.label}</span>
            </li>
          ))}
        </ol>
      )}

      {t.deadline && (t.status === "funded" || t.status === "claimed") ? (
        <p><small>Goes back to the sender if not delivered by {new Date(t.deadline * 1000).toLocaleString()}.</small></p>
      ) : null}

      <div className="copyline">
        <span className="row-label">Code</span>
        <span className="mono-inline" style={{ flex: 1 }}>{t.code}</span>
        <CopyButton value={t.code} />
      </div>
      {t.payout?.ref ? (
        <div className="copyline">
          <span className="row-label">Payout ref</span>
          <span className="mono-inline" style={{ flex: 1 }}>{t.payout.ref}</span>
          <CopyButton value={t.payout.ref} />
        </div>
      ) : null}

      <h2>Proof on Stellar</h2>
      <div className="rows">
        {t.contractId ? (
          <Row
            href={`${EXPERT}/contract/${t.contractId}`}
            label={t.contractTransferId ? `Contract · #${t.contractTransferId}` : "Contract"}
            value={short(t.contractId)}
            copy={t.contractId}
          />
        ) : null}
        {t.txHashes.map((h) => (
          <Row key={h.hash} href={`${EXPERT}/tx/${h.hash}`} label={h.label} value={short(h.hash)} copy={h.hash} />
        ))}
      </div>
      {t.payout && t.payout.method === "bank" ? <p><small>Test network. The bank payout is simulated.</small></p> : null}
    </>
  );
}
