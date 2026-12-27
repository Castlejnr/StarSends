import Link from "next/link";
import { getTransfer, local, money, rateText } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { Breakdown, Person } from "../../../components/money";
import { PayButton } from "../../../components/PayButton";
import { WalletPay } from "../../../components/WalletPay";
import { WalletLink } from "../../../components/WalletLink";

export const dynamic = "force-dynamic";

export default async function Pay({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getTransfer(code);
  if (!t) {
    return (
      <main>
        <h1>Link not active</h1>
        <p>Start the send again in WhatsApp.</p>
      </main>
    );
  }
  if (t.status !== "awaiting_payment") {
    return (
      <main>
        <h1>Already paid</h1>
        <Link className="cta" href={`/r/${t.code}`}>See receipt</Link>
      </main>
    );
  }
  const fee = t.amountUsd * 0.01;
  // Small sends: StarSends pays the card partner's fee, so the card is the easy way. Bigger sends: the wallet, with no card fee, comes first.
  const small = t.amountUsd < 20;
  const gets = t.quotedRate ? local((t.amountUsd - fee) * t.quotedRate, t.currency) : null;
  return (
    <main>
      <Person label="Sending to" who={t.toMasked} />
      <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
      {gets ? <p>They get about <b><Money>{gets}</Money></b>.</p> : null}
      <Breakdown
        rows={[
          { label: "You send", value: money(t.amountUsd) },
          { label: "StarSends fee (1%)", value: money(fee) },
          ...(t.quotedRate ? [{ label: "Rate", value: rateText(t.quotedRate, t.currency), money: false }] : []),
          ...(gets ? [{ label: "They get", value: `≈ ${gets}`, strong: true }] : []),
        ]}
      />
      <ul className="facts">
        <li>Held in a Stellar contract until they collect.</li>
        <li>Back to you automatically if they don&apos;t collect in 3 days.</li>
        {small ? <li>No card fee for you: the card partner&apos;s page shows its own fee (about $0.50), and StarSends pays it, so the full {money(t.amountUsd)} is sent.</li> : <li>By card, the payment partner shows its own fee before you confirm. A Stellar wallet has no card fee.</li>}
      </ul>
      {small ? (
        <>
          <PayButton code={t.code} label={`Pay ${money(t.amountUsd)} by card or bank`} />
          <p className="fee-note"><small>Opens the card partner in a new tab with your details filled in. This page tracks the payment.</small></p>
          <WalletPay code={t.code} amount={money(t.amountUsd)} />
          <WalletLink code={t.code} amount={money(t.amountUsd)} />
        </>
      ) : (
        <>
          <WalletPay code={t.code} amount={money(t.amountUsd)} primary />
          <WalletLink code={t.code} amount={money(t.amountUsd)} />
          <PayButton code={t.code} label={`Pay ${money(t.amountUsd)} by card or bank`} ghost />
        </>
      )}
      <p><small>Test network. Stellar&apos;s test partner stands in for the card. No real money moves.</small></p>
    </main>
  );
}
