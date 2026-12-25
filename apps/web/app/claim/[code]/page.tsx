import Link from "next/link";
import { getTransfer, local, money } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { ClaimForm } from "../../../components/ClaimForm";

export const dynamic = "force-dynamic";

export default async function Claim({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ k?: string }> }) {
  const { code } = await params;
  const { k = "" } = await searchParams;
  const t = await getTransfer(code);
  if (!t) {
    return (
      <main>
        <h1>Nothing waiting</h1>
        <p>We couldn't find money for this link.</p>
      </main>
    );
  }
  if (t.status !== "funded") {
    return (
      <main>
        <h1>Already moved on</h1>
        <Link className="cta" href={`/r/${t.code}`}>See receipt</Link>
      </main>
    );
  }
  const amount = money(t.amountUsd);
  if (!k) {
    return (
      <main>
        <p className="eyebrow">From {t.fromMasked}</p>
        <h1 className="big"><Money>{amount}</Money></h1>
        <p>Tap the link in the message the sender forwarded you. StarSends then sends you your own collect link in WhatsApp.</p>
      </main>
    );
  }
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <p className="eyebrow">From {t.fromMasked}</p>
      <h1 className="big"><Money>{amount}</Money></h1>
      <ClaimForm code={t.code} k={k} amount={amount} gets={gets} />
      <p><small>Test network. The bank payout is simulated. No real money moves.</small></p>
    </main>
  );
}
