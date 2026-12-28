import Link from "next/link";
import { getTransfer, local, money } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { ClaimForm } from "../../../components/ClaimForm";
import { Person } from "../../../components/money";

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
        <Person label="Money from" who={t.fromMasked} />
        <h1 className="big"><Money>{amount}</Money></h1>
        <p>Say hi to StarSends on WhatsApp, or tap the note the sender sent you. StarSends then sends you your own collect link.</p>
      </main>
    );
  }
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <Person label="Money from" who={t.fromMasked} />
      <p className="status-line">You&apos;ve got money waiting</p>
      <h1 className="big"><Money>{amount}</Money></h1>
      {gets ? <p>That&apos;s about <b><Money>{gets}</Money></b> to your bank or mobile money.</p> : null}
      <ClaimForm code={t.code} k={k} amount={amount} gets={gets} usdc={money(t.amountUsd * 0.99)} currency={t.currency} />
      <p><small>Test network. The bank payout is simulated. No real money moves.</small></p>
    </main>
  );
}
