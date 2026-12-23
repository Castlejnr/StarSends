import { API, getTransfer, local, money } from "../../../lib/api";

export const dynamic = "force-dynamic";

export default async function Claim({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ k?: string }> }) {
  const { code } = await params;
  const { k = "" } = await searchParams;
  const t = await getTransfer(code);
  if (!t || t.status !== "funded") {
    return (
      <main>
        <h1><span>★</span> Get your money</h1>
        <p>{t ? <a href={`/r/${t.code}`}>This transfer has already moved on. See its receipt.</a> : "We couldn't find money waiting with this link."}</p>
      </main>
    );
  }
  if (!k) {
    return (
      <main>
        <h1><span>★</span> You've got {money(t.amountUsd)}</h1>
        <p>To collect it, open the message the sender forwarded you and tap its link. It opens WhatsApp with StarSends, which sends you your own collect link.</p>
      </main>
    );
  }
  const gets = t.quotedRate ? local(t.amountUsd * 0.99 * t.quotedRate, t.currency) : null;
  return (
    <main>
      <h1><span>★</span> You've got {money(t.amountUsd)}</h1>
      <p>From {t.fromMasked}. Choose where it goes.</p>
      <form className="steps" method="post" action={`${API}/api/transfers/${t.code}/claim`}>
        <input type="hidden" name="method" value="bank" />
        <input type="hidden" name="k" value={k} />
        <div className="step">
          <b>To my bank or mobile money{gets ? ` (about ${gets})` : ""}</b>
          <label>Account or mobile money number<input name="account" required inputMode="numeric" autoComplete="off" /></label>
          <label>Bank or provider<input name="provider" required /></label>
          <label>Name on the account<input name="name" required autoComplete="name" /></label>
          <button className="cta" type="submit">Send it to my account</button>
        </div>
      </form>
      <form className="steps" method="post" action={`${API}/api/transfers/${t.code}/claim`}>
        <input type="hidden" name="method" value="keep" />
        <input type="hidden" name="k" value={k} />
        <div className="step">
          <b>Keep it as dollars in StarSends</b>
          <p>Spend or send it later from WhatsApp.</p>
          <button className="cta" type="submit">Keep {money(t.amountUsd)}</button>
        </div>
      </form>
      <p><small>Test network: Stellar's test payment partner stands in for the bank or mobile money payout. No real money moves.</small></p>
    </main>
  );
}
