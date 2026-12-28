import Link from "next/link";
import { Quote } from "../components/Quote";

export default function Home() {
  return (
    <main>
      <img className="hero-logo" src="/logo.svg" alt="StarSends logo: money moving between two stars" width={88} height={88} />
      <h1>Send money on WhatsApp</h1>
      <p>It arrives as promised, or it comes back to you.</p>
      <Quote />
      <div className="steps">
        <div className="step"><b>1. Message the bot</b><p>Type &quot;send 50 to&quot; and their number or WhatsApp username.</p></div>
        <div className="step"><b>2. Pay by card, bank or Stellar wallet</b><p>You see what they get before you pay.</p></div>
        <div className="step"><b>3. They tap your message</b><p>It goes to their bank, their mobile money or their own Stellar wallet, or stays as dollars.</p></div>
        <div className="step"><b>Guaranteed</b><p>A Stellar smart contract holds the money until delivery is confirmed, and refunds you if it isn&apos;t.</p></div>
      </div>
      <Link className="cta" href="/try">Try it now</Link>
      <p><small>Stellar test network. No real money moves. <Link href="/privacy">Privacy</Link></small></p>
    </main>
  );
}
