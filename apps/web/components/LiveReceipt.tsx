"use client";
import { useEffect, useState } from "react";
import { CLIENT_API as API, TransferView, local, money } from "../lib/api";
import { CopyButton, Icons, Money, Row, haptic } from "./ui";
import { Breakdown, Person, TimeLeft } from "./money";

const EXPERT = "https://stellar.expert/explorer/testnet";
const FINAL: TransferView["status"][] = ["delivered", "refunded", "cancelled", "added"];
const short = (s: string, a = 6, b = 6) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);

function steps(t: TransferView) {
  const order = ["awaiting_payment", "funded", "claimed", "delivered"] as const;
  const at = order.indexOf(t.status as (typeof order)[number]);
  const list = [
    { label: t.paidFromWallet ? `Paid from Stellar wallet ${t.paidFromWallet}` : at >= 1 ? (t.approved ? "Approved by fingerprint or face, paid from balance" : "Paid") : t.paying === "card" ? "Paying by card, finish in the card partner's tab" : "Paid", done: at >= 1 },
    { label: "Locked in guarantee contract", done: at >= 1 },
    { label: t.autoPayout ? "Went to their usual place" : "Receiver collected", done: at >= 2 },
    { label: t.payout?.method === "keep" ? "Kept as dollars" : t.payout?.method === "wallet" ? `Sent to Stellar wallet ${t.payout.wallet ?? ""}`.trim() : "Delivered", done: at >= 3 },
  ];
  const current = list.findIndex((s) => !s.done);
  return list.map((s, i) => ({ ...s, active: i === current }));
}

const headline: Record<TransferView["status"], string> = {
  awaiting_payment: "Waiting for payment",
  funded: "Waiting for them to collect",
  claimed: "Paying out now",
  delivered: "Delivered",
  refunded: "Refunded to the sender",
  cancelled: "Cancelled",
  added: "Added to your balance",
};

export function LiveReceipt({ initial }: { initial: TransferView }) {
  const [t, setT] = useState(initial);
  const [justDone, setJustDone] = useState(false);
  const final = FINAL.includes(t.status);

  useEffect(() => {
    if (final || !API) return;
    const id = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/transfers/${encodeURIComponent(t.code)}`, { cache: "no-store" });
        if (!r.ok) return;
        const next = (await r.json()) as TransferView;
        if (next.status === "delivered" || next.status === "added") { haptic(); setJustDone(true); }
        setT(next);
      } catch {}
    }, 3000);
    return () => clearInterval(id);
  }, [final, t.code]);

  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  const exception = t.status === "refunded" ? "Refunded" : t.declined ? "Declined" : t.status === "cancelled" ? "Cancelled" : t.error ? "Problem" : null;
  const paid = t.partnerFeeUsd && !t.feeCoveredUsd ? t.amountUsd + t.partnerFeeUsd : t.amountUsd;

  async function share() {
    haptic();
    const url = `${location.origin}/r/${t.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "StarSends receipt", url });
      else await navigator.clipboard.writeText(url);
    } catch {}
  }

  if (t.kind === "topup") {
    const added = t.status === "added";
    const topSteps = [
      { label: t.paidFromWallet ? `Paid from Stellar wallet ${t.paidFromWallet}` : t.paying === "card" ? "Paying by card, finish in the card partner's tab" : "Paid", done: added },
      { label: "Added to your StarSends balance", done: added },
    ];
    return (
      <>
        <div className="receipt-head">
          <Person label="Adding money to" who="Your StarSends balance" self />
          {t.error ? <span className="badge bad">Problem</span> : null}
        </div>
        {added ? <div className={`done-mark ${justDone ? "" : "still"}`} aria-hidden>{Icons.check}</div> : null}
        <p className={`status-line ${added ? "ok" : ""}`} aria-live="polite">{added ? "Added to your balance" : "Waiting for payment"}</p>
        <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
        {t.error ? <p className="error" role="alert">{t.error}</p> : null}
        <ol className="progress">
          {topSteps.map((s, i) => (
            <li key={s.label} className={s.done ? "done" : i === topSteps.findIndex((x) => !x.done) ? "now" : ""}>
              <span className="dot" aria-hidden>{s.done ? Icons.check : null}</span>
              <span>{s.label}</span>
            </li>
          ))}
        </ol>
        {added ? <p>Your sends from the balance now take one tap in WhatsApp: type <span className="code-inline">send 20 to Ana</span> and tap <b>Send now</b>.</p> : null}
        {added && t.partnerFeeUsd ? <Breakdown rows={[{ label: "You paid", value: money(t.amountUsd + t.partnerFeeUsd) }, { label: "Card partner fee", value: money(t.partnerFeeUsd) }, { label: "Added to balance", value: money(t.amountUsd), strong: true }]} /> : null}
        <div className="copyline">
          <span className="row-label">Code</span>
          <span className="mono-inline" style={{ flex: 1 }}>{t.code}</span>
          <CopyButton value={t.code} />
        </div>
        {t.txHashes.length ? (
          <details className="proof">
            <summary>Proof on Stellar · {t.txHashes.length}</summary>
            <div className="rows">
              {t.txHashes.map((h) => (
                <Row key={h.hash} href={`${EXPERT}/tx/${h.hash}`} label={h.label} value={short(h.hash)} copy={h.hash} />
              ))}
            </div>
          </details>
        ) : null}
        <p><small>Your balance is dollars (USDC) in your own Stellar account. Move it to your bank or any Stellar wallet anytime from your account page.</small></p>
      </>
    );
  }

  return (
    <>
      <div className="receipt-head">
        <Person label={`From ${t.fromMasked} to`} who={t.toMasked} />
        {exception ? <span className={`badge ${t.error && !["refunded", "cancelled"].includes(t.status) ? "bad" : "warn"}`}>{exception}</span> : null}
      </div>

      {t.status === "delivered" ? <div className={`done-mark ${justDone ? "" : "still"}`} aria-hidden>{Icons.check}</div> : null}
      <p className={`status-line ${t.status === "delivered" ? "ok" : ""}`} aria-live="polite">{t.declined ? "Declined, back to the sender" : headline[t.status]}</p>
      <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
      {gets && t.payout?.method !== "keep" && t.payout?.method !== "wallet" && !["cancelled", "refunded"].includes(t.status) ? <p>About <b><Money>{gets}</Money></b> to the receiver.</p> : null}
      {t.error ? <p className="error" role="alert">{t.error}</p> : null}

      {t.status === "refunded" || t.status === "cancelled" ? (
        <p>{t.status === "refunded" ? "Not collected in time, so the contract sent it back to the sender." : t.declined ? "The receiver sent it back. The contract returned it to the sender's StarSends balance." : t.txHashes.length ? "The sender took it back before it was collected." : "This send was cancelled before payment."}</p>
      ) : (
        <ol className="progress">
          {steps(t).map((s) => (
            <li key={s.label} className={s.done ? "done" : s.active ? "now" : ""}>
              <span className="dot" aria-hidden>{s.done ? Icons.check : null}</span>
              <span>{s.label}</span>
            </li>
          ))}
        </ol>
      )}

      {t.deadline && t.status === "funded" ? (
        <p><small>Goes back to the sender in <TimeLeft deadline={t.deadline} /> if not collected.</small></p>
      ) : null}

      {t.status !== "awaiting_payment" ? (
        <Breakdown
          rows={[
            { label: "Sender paid", value: money(paid) },
            ...(t.feeCoveredUsd ? [{ label: "Card partner fee", value: "Paid by StarSends", money: false }] : t.partnerFeeUsd ? [{ label: "Card partner fee", value: money(t.partnerFeeUsd) }] : []),
            { label: ["cancelled", "refunded"].includes(t.status) ? "Returned to sender" : "Held in contract", value: money(t.amountUsd), strong: ["cancelled", "refunded"].includes(t.status) },
            ...(t.payout?.method === "wallet" && t.status === "delivered" ? [{ label: "Receiver got (USDC)", value: money(t.amountUsd * 0.99), strong: true }] : gets && t.payout?.method !== "keep" && !["cancelled", "refunded"].includes(t.status) ? [{ label: "Receiver gets", value: `≈ ${gets}`, strong: true }] : []),
          ]}
        />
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

      <div className="share-row">
        <button className="btn-ghost" onClick={share}>{Icons.share} Share receipt</button>
      </div>

      {t.contractId || t.txHashes.length ? (
        <details className="proof">
          <summary>Proof on Stellar · {t.txHashes.length + (t.contractId ? 1 : 0)}</summary>
          <div className="rows">
            {t.contractId ? (
              <Row href={`${EXPERT}/contract/${t.contractId}`} label={t.contractTransferId ? `Contract · #${t.contractTransferId}` : "Contract"} value={short(t.contractId)} copy={t.contractId} />
            ) : null}
            {t.txHashes.map((h) => (
              <Row key={h.hash} href={`${EXPERT}/tx/${h.hash}`} label={h.label} value={short(h.hash)} copy={h.hash} />
            ))}
          </div>
        </details>
      ) : null}
      {t.payout && t.payout.method === "bank" ? <p><small>Test network. The bank payout is simulated.</small></p> : null}
    </>
  );
}
