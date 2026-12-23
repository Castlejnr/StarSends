export default function Home() {
  return (
    <main>
      <h1><span>★</span> StarSends</h1>
      <p>Send money to anyone on WhatsApp, as easily as sending a message. It arrives as promised, or it comes back to you.</p>
      <div className="steps">
        <div className="step"><b>1. Chat the StarSends bot.</b> Type "send 50 to" and their number.</div>
        <div className="step"><b>2. Pay by card or bank.</b> You see exactly what they get before you pay.</div>
        <div className="step"><b>3. They tap your message.</b> The money goes to their bank or mobile money, or stays as dollars in their chat.</div>
        <div className="step"><b>Guaranteed.</b> Your money waits in a Stellar smart contract and is only paid out once delivery is confirmed. If it isn't delivered in time, it comes back to you automatically.</div>
      </div>
      <a className="cta" href="/try">Try it in your browser</a>
      <p><small>StarSends is a Stellar Hacks: Full Orbit entry. It runs on Stellar's test network: no real money moves yet.</small></p>
    </main>
  );
}
