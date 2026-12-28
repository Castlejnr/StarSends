import Link from "next/link";
import { getTransfer, money } from "../../../lib/api";
import { Money } from "../../../components/ui";
import { Person } from "../../../components/money";
import { ApproveSend } from "../../../components/ApproveSend";

export const dynamic = "force-dynamic";

export default async function Approve({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getTransfer(code);
  if (!t || t.kind === "topup") {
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
        <h1>Already sent</h1>
        <Link className="cta" href={`/r/${t.code}`}>See receipt</Link>
      </main>
    );
  }
  return (
    <main>
      <Person label="Sending from your balance to" who={t.toMasked} />
      <h1 className="big"><Money>{money(t.amountUsd)}</Money></h1>
      <ul className="facts">
        <li>You turned on fingerprint or face approval, so money only leaves your balance once your phone approves this send.</li>
        <li>Your phone signs this one send with its passkey, and StarSends checks the signature before the money moves.</li>
        <li>Held in a Stellar contract until they collect, and back to you if they don&apos;t in 3 days.</li>
      </ul>
      <ApproveSend code={t.code} amount={money(t.amountUsd)} />
      <p><small>Your fingerprint or face never leaves your phone. Test network: no real money moves.</small></p>
    </main>
  );
}
