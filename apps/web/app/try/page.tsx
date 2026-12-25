import Chat from "./Chat";

export const metadata = { title: "Try StarSends" };

export default function Try() {
  return (
    <main style={{ maxWidth: "62rem" }}>
      <h1><span>★</span> Try it</h1>
      <p>Two chats with the real StarSends bot, using demo numbers. Send money from one to the other.</p>
      <Chat />
    </main>
  );
}
