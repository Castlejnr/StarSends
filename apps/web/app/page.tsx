import Link from "next/link";
import { Quote } from "../components/Quote";

export default function Home() {
  return (
    <main>
      <img className="hero-logo" src="/logo.svg" alt="StarSends logo: money moving between two stars" width={88} height={88} />
      <h1>Send money on WhatsApp</h1>
      <p>It arrives as promised, or it comes back to you.</p>
      <p className="brand-line">One star sends. Another receives.</p>
      <Quote />
      <div className="steps">
        <div className="step"><b>1. Open your StarSends chat</b><p>Tap +, share their contact and pick an amount. You never leave WhatsApp.</p></div>
        <div className="step"><b>2. Pay in one tap</b><p>From your StarSends balance, or by card, bank or Stellar wallet. You see the full cost in dollars first.</p></div>
        <div className="step"><b>3. They get it on WhatsApp</b><p>They keep it as dollars, or send it to their bank or mobile money in their own money, or to their own Stellar wallet.</p></div>
        <div className="step"><b>Guaranteed</b><p>A Stellar smart contract holds the money until delivery is confirmed, and refunds you if it isn&apos;t.</p></div>
      </div>
      <Link className="cta" href="/try">Try it now</Link>
      <p><small>Stellar test network. No real money moves. <Link href="/privacy">Privacy</Link></small></p>
    </main>
  );
}
