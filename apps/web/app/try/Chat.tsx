"use client";
import { useEffect, useRef, useState } from "react";

interface Msg { at: number; text: string; buttons?: { id: string; title: string }[]; link?: { label: string; url: string }; mine?: boolean }

const API = process.env.NEXT_PUBLIC_API_URL ?? "";

/** One phone. Talks to the real StarSends bot through its demo-number endpoint. */
function Phone({ name, phone, other, onForward, inject }: { name: string; phone: string; other: string; onForward: (code: string) => void; inject: string | null }) {
  const [mine, setMine] = useState<Msg[]>([]);
  const [bot, setBot] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  async function send(t: string) {
    if (!t.trim()) return;
    setMine((m) => [...m, { at: Date.now(), text: t, mine: true }]);
    setText("");
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`${API}/api/sim/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, text: t }) });
      const d = await r.json();
      if (d.messages) setBot(d.messages);
      if (!r.ok) setErr(d.error ?? "Something went wrong");
    } catch {
      setErr("Couldn't reach the StarSends server.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (inject) send(inject);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inject]);

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const r = await fetch(`${API}/api/sim/inbox?phone=${phone}`);
        const d = await r.json();
        if (d.messages) setBot(d.messages);
      } catch {}
    }, 3000);
    return () => clearInterval(id);
  }, [phone]);

  const all = [...mine, ...bot.map((m) => ({ ...m, mine: false }))].sort((a, b) => a.at - b.at);
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollIntoView, which React would treat as a cleanup function.
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [all.length]);

  return (
    <div className="phone">
      <div className="phone-top"><b>{name}</b> <small>+{phone.slice(0, 1)} {phone.slice(1, 4)} {phone.slice(4, 7)} {phone.slice(7)}</small></div>
      <div className="msgs">
        {all.length === 0 ? <p className="hint">Say hi to StarSends.</p> : null}
        {all.map((m, i) => {
          const claim = /claim%20([A-Z0-9]{6,12})|claim ([A-Z0-9]{6,12})/.exec(m.text);
          const isForward = !m.mine && m.text.startsWith("★ I sent you") && claim;
          return (
            <div key={i} className={m.mine ? "bubble me" : "bubble"}>
              <span style={{ whiteSpace: "pre-wrap" }}>{isForward ? m.text.replace(/https:\/\/wa\.me\S+/, "[link]") : m.text}</span>
              {m.link ? <a className="chip" href={m.link.url} target="_blank" rel="noreferrer">{m.link.label} ↗</a> : null}
              {m.buttons?.map((b) => (
                <button key={b.id} className="chip" onClick={() => send(b.id)} disabled={busy}>{b.title}</button>
              ))}
              {isForward ? <button className="chip" onClick={() => onForward(claim![1] ?? claim![2])}>Forward to {other}</button> : null}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err ? <p className="error" style={{ margin: ".3rem .6rem" }}>{err}</p> : null}
      <form className="compose" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={busy ? "StarSends is typing…" : "Message"} disabled={busy} />
        <button className="cta" type="submit" disabled={busy}>Send</button>
      </form>
    </div>
  );
}

export default function Chat() {
  // Each visitor gets their own pair of fictional 555-01xx numbers.
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [inject, setInject] = useState<string | null>(null);
  useEffect(() => {
    const saved = localStorage.getItem("ss-demo-pair");
    if (saved) return setPair(JSON.parse(saved));
    const area = String(200 + Math.floor(Math.random() * 700));
    const a = 10 + Math.floor(Math.random() * 80);
    const p: [string, string] = [`1${area}55501${a}`, `1${area}55501${a + 1}`];
    localStorage.setItem("ss-demo-pair", JSON.stringify(p));
    setPair(p);
  }, []);
  if (!pair) return null;
  return (
    <>
      <div className="phones">
        <Phone name="You (sender)" phone={pair[0]} other="your friend" onForward={(c) => setInject(`claim ${c}#${Date.now()}`)} inject={null} />
        <Phone name="Your friend (receiver)" phone={pair[1]} other="you" onForward={() => undefined} inject={inject ? inject.split("#")[0] : null} />
      </div>
      <p><small>Try: <code>send 5 to +{pair[1]}</code>. Fictional 555-01xx numbers, Stellar test network, no real money.</small></p>
    </>
  );
}
