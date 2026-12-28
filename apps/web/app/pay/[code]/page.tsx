import Link from "next/link";
import { getTransfer, local, money, rateText } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { Breakdown, Person } from "../../../components/money";
import { LocalPay } from "../../../components/LocalPay";
import { WalletPay } from "../../../components/WalletPay";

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
        <h1>{t.kind === "topup" ? "Already added" : "Already paid"}</h1>
        <Link className="cta" href={`/r/${t.code}`}>See receipt</Link>
      </main>
    );
  }
  if (t.kind === "topup") {
    return (
      <main>
        <Person label="Adding money to" who="Your StarSends balance" self />
        <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
        <ul className="facts">
          <li>No StarSends fee to add money. By card, the payment partner shows its own fee first.</li>
          <li>After this, your sends from the balance take one tap in WhatsApp, with no page to open.</li>
          <li>It stays yours: dollars (USDC) in your own Stellar account. Move it to your bank or any Stellar wallet anytime.</li>
        </ul>
        <LocalPay code={t.code} amount={money(t.amountUsd)} />
        <p className="fee-note"><small>Bank transfer, OPay, PalmPay, Pix, SPEI, PSE, Nequi, Mercado Pago, USSD or card.</small></p>
        <WalletPay code={t.code} amount={money(t.amountUsd)} />
        <p><small>Test network. Bank and app payments are simulated, and Stellar&apos;s test partner stands in for cards. No real money moves.</small></p>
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
          <LocalPay code={t.code} amount={money(t.amountUsd)} />
          <p className="fee-note"><small>Bank transfer, OPay, PalmPay, Pix, SPEI, PSE, Nequi, Mercado Pago, USSD or card.</small></p>
          <WalletPay code={t.code} amount={money(t.amountUsd)} />
        </>
      ) : (
        <>
          <WalletPay code={t.code} amount={money(t.amountUsd)} primary />
          <LocalPay code={t.code} amount={money(t.amountUsd)} ghost />
        </>
      )}
      <p><small>Test network. Bank and app payments are simulated, and Stellar&apos;s test partner stands in for cards. No real money moves.</small></p>
    </main>
  );
}
