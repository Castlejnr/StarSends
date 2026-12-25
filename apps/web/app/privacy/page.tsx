import Link from "next/link";

export const metadata = {
  title: "Privacy: StarSends",
  description: "What StarSends keeps about you, why, who else sees it, and how to delete it.",
};

const REPO = "https://github.com/Castlejnr/StarSends";

export default function Privacy() {
  return (
    <main className="prose">
      <h1>Privacy</h1>
      <p>What StarSends keeps about you, why, who else sees it, and how to delete it.</p>
      <p><small>Last updated December 25, 2026.</small></p>

      <h2>What StarSends is</h2>
      <p>
        StarSends lets you send money to anyone on WhatsApp, held by a contract on the Stellar network until it arrives.
        It runs on the Stellar test network: no real money moves, and bank payouts are simulated.
      </p>

      <h2>What we keep</h2>
      <ul>
        <li><b>Your WhatsApp number,</b> and your WhatsApp username or user id when WhatsApp sends one. This is your StarSends account.</li>
        <li><b>A Stellar account made for you,</b> and its 12-word recovery phrase, encrypted. You can take the phrase and full control at any time.</li>
        <li><b>Your sends:</b> who sent to whom, the amount, the currency, the status and the Stellar transaction links shown on each receipt.</li>
        <li><b>Where you take money,</b> if you choose a bank or wallet: the bank name, account number and name you type, or the wallet address. Your usual place, only if you set one.</li>
        <li><b>Names you give contacts</b> when you share a contact to send to them, so you can pick them again.</li>
        <li><b>When you last wrote to us,</b> because WhatsApp only lets us reply freely for 24 hours.</li>
      </ul>
      <p>
        We don&apos;t keep the text of your chat. Card and bank payments are made on the payment partner&apos;s own page,
        so StarSends never sees your card number. Our server logs may briefly hold message details while we fix problems.
      </p>

      <h2>Why</h2>
      <p>
        Only to run your sends: to know who you are, to tell the person you send to, to pay out, to show receipts and to
        refund you when a send doesn&apos;t arrive. We don&apos;t sell your data, show ads or use it for marketing.
      </p>

      <h2>Who else sees it</h2>
      <ul>
        <li><b>Meta (WhatsApp)</b> carries the messages between you and StarSends.</li>
        <li><b>The Stellar network</b> is public. It records amounts and account addresses for each send. It doesn&apos;t record your number or name: the receiver is stored only as a scrambled code.</li>
        <li><b>The payment partner</b> (the Stellar test anchor) handles card and bank payments in.</li>
        <li><b>Railway and Vercel</b> host our server and this website.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        Until you delete it. Because this is a test, we may also wipe all test data when the test ends.
      </p>

      <h2>Delete your data</h2>
      <p>
        In your StarSends chat on WhatsApp, type <b>delete my data</b> and tap <b>Delete my data</b>. This removes your
        account, your username, your usual payout place and the names you gave contacts, and takes your number off past
        receipts. It waits until none of your sends are still in progress and your balance is $0, so you don&apos;t lose
        money. Records on the Stellar network are public and can&apos;t be deleted, but they don&apos;t hold your number or name.
      </p>

      <h2>Questions</h2>
      <p>
        Open an issue on the <a href={`${REPO}/issues`}>StarSends GitHub page</a>. We&apos;ll update this page if anything here changes.
      </p>

      <p><Link href="/">Back to StarSends</Link></p>
    </main>
  );
}
