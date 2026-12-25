import Link from "next/link";
import { getTransfer, local, money } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { PayButton } from "../../../components/PayButton";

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
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <p className="eyebrow">Send to {t.toMasked}</p>
      <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
      {gets ? <p>They get about <Money>{gets}</Money> after a 1% fee.</p> : null}
      <ul className="facts">
        <li>Held in a guarantee contract until it's delivered.</li>
        <li>Comes back to you if it isn't delivered in time.</li>
      </ul>
      <PayButton code={t.code} label={`Pay ${money(t.amountUsd)}`} />
      <p><small>Test network. Stellar's test partner stands in for the card. No real money moves.</small></p>
    </main>
  );
}
