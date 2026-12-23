import { getTransfer, local, money, statusText } from "../../../lib/api";

export const dynamic = "force-dynamic";

const EXPERT = "https://stellar.expert/explorer/testnet";

export default async function Receipt({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getTransfer(code);
  if (!t) {
    return (
      <main>
        <h1><span>★</span> Receipt</h1>
        <p>We couldn't find this transfer. Check the link, or ask the bot for your history.</p>
      </main>
    );
  }
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <h1><span>★</span> {money(t.amountUsd)}</h1>
      <p>From {t.fromMasked} to {t.toMasked}{gets ? `, who gets about ${gets}` : ""}.</p>
      <div className="steps">
        <div className="step"><b>Status:</b> {statusText[t.status]}</div>
        {t.deadline ? (
          <div className="step"><b>Guaranteed until:</b> {new Date(t.deadline * 1000).toUTCString()}. If it isn't delivered by then, the money goes back to the sender.</div>
        ) : null}
      </div>
      <h2>Proof on Stellar</h2>
      <p>Every step of this transfer is recorded on Stellar's test network. Anyone can check it.</p>
      <div className="steps">
        {t.contractId ? (
          <div className="step">
            <b>Guarantee contract:</b>{" "}
            <a href={`${EXPERT}/contract/${t.contractId}`}>{t.contractId.slice(0, 8)}…{t.contractId.slice(-6)}</a>
            {t.contractTransferId ? ` · transfer #${t.contractTransferId}` : ""}
          </div>
        ) : null}
        {t.txHashes.map((h) => (
          <div className="step" key={h.hash}>
            <b>{h.label}:</b> <a href={`${EXPERT}/tx/${h.hash}`}>{h.hash.slice(0, 10)}…</a>
          </div>
        ))}
      </div>
    </main>
  );
}
