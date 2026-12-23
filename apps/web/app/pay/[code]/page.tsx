import { API, getTransfer, local, money } from "../../../lib/api";

export const dynamic = "force-dynamic";

export default async function Pay({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getTransfer(code);
  if (!t) {
    return (
      <main>
        <h1><span>★</span> Pay</h1>
        <p>This payment link isn't active. Go back to WhatsApp and start the send again.</p>
      </main>
    );
  }
  if (t.status !== "awaiting_payment") {
    return (
      <main>
        <h1><span>★</span> Already paid</h1>
        <p><a href={`/r/${t.code}`}>See the receipt</a></p>
      </main>
    );
  }
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <h1><span>★</span> Send {money(t.amountUsd)}</h1>
      <p>To {t.toMasked}{gets ? `. They get about ${gets} after a 1% fee` : ""}.</p>
      <div className="steps">
        <div className="step"><b>Held safely.</b> Your money waits in a guarantee contract until delivery is confirmed.</div>
        <div className="step"><b>Or it comes back.</b> If it isn't delivered in time, it returns to you automatically.</div>
      </div>
      <form method="post" action={`${API}/api/transfers/${t.code}/pay`}>
        <button className="cta" type="submit">Pay {money(t.amountUsd)} by card or bank</button>
      </form>
      <p><small>Test network: Stellar's test payment partner stands in for the card or bank. No real money moves.</small></p>
    </main>
  );
}
