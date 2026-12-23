import Chat from "./Chat";

export const metadata = { title: "Try StarSends in your browser" };

export default function Try() {
  return (
    <main style={{ maxWidth: "62rem" }}>
      <h1><span>★</span> Try StarSends</h1>
      <p>
        These two chats talk to the real StarSends bot, exactly as WhatsApp would, using two demo numbers. Send money from one to the other,
        pay with Stellar&apos;s test payment partner, forward the claim message and collect it. Every step lands on Stellar&apos;s test network.
      </p>
      <Chat />
    </main>
  );
}
