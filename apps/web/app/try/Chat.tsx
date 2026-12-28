"use client";
import { useEffect, useRef, useState } from "react";
import { CopyButton, haptic } from "../../components/ui";
import { COUNTRIES, errText } from "../../lib/api";

interface Msg { at: number; text: string; buttons?: { id: string; title: string }[]; link?: { label: string; url: string }; mine?: boolean; note?: string }

const API = process.env.NEXT_PUBLIC_API_URL_PREVIEW || process.env.NEXT_PUBLIC_API_URL ? "/bot" : "";

/** One phone. Talks to the real StarSends bot through its demo-number endpoint. */
function Phone({ name, phone, username, other, onTell, inject, note, contact }: { name: string; phone: string; username: string; other: string; onTell: (code: string, text: string) => void; inject: string | null; note?: { at: number; code: string; text: string } | null; contact?: { name: string; phone: string; currency: string } }) {
  const [sheet, setSheet] = useState(false);
  const [mine, setMine] = useState<Msg[]>([]);
  const [bot, setBot] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);

  async function send(t: string, shown?: string) {
    if (!t.trim()) return;
    haptic();
    setMine((m) => [...m, { at: Date.now(), text: shown ?? t, mine: true }]);
    setText("");
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`${API}/api/sim/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, text: t, username }) });
      const d = await r.json();
      if (d.messages) setBot(d.messages);
      if (!r.ok) setErr(errText(d.error) ?? "Something went wrong");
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
    const load = async () => {
      try {
        const r = await fetch(`${API}/api/sim/inbox?phone=${phone}`);
        const d = await r.json();
        if (d.messages) setBot(d.messages);
      } catch {}
      setLoaded(true);
    };
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [phone]);

  const notes: Msg[] = note ? [{ at: note.at, text: note.text, mine: false, note: note.code } as Msg] : [];
  const all = [...mine, ...notes, ...bot.map((m) => ({ ...m, mine: false }))].sort((a, b) => a.at - b.at);
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollIntoView, which React would treat as a cleanup function.
    // Scroll only the chat, never the page.
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [all.length]);

  return (
    <div className="phone">
      <div className="phone-top"><b>{name}</b> <small>+{phone.slice(0, 1)} {phone.slice(1, 4)} {phone.slice(4, 7)} {phone.slice(7)} · @demo.{username}</small></div>
      <div className="msgs">
        {!loaded && all.length === 0 ? <><div className="skel skel-card" style={{ width: "70%" }} /><div className="skel skel-card" style={{ width: "55%", alignSelf: "flex-end" }} /></> : null}
        {loaded && all.length === 0 ? <p className="hint">Say hi to StarSends.</p> : null}
        {all.map((m, i) => {
          // The sender's one tap: WhatsApp would open their chat with the friend, the note already written.
          const tell = m.link && m.link.url.startsWith("https://wa.me/") ? decodeURIComponent(m.link.url.split("?text=")[1] ?? "") : null;
          const tellCode = tell ? /claim%20([A-Z0-9]{6,12})|claim ([A-Z0-9]{6,12})/.exec(tell) : null;
          if (m.note) {
            return (
              <div key={i} className="bubble note">
                <small className="note-from">From {other}</small>
                <span style={{ whiteSpace: "pre-wrap" }}>{m.text.replace(/Tap to get it:.*$/, "").trim()}</span>
                <button className="chip" onClick={() => send(`claim ${m.note}`)} disabled={busy}>Tap to get it</button>
              </div>
            );
          }
          return (
            <div key={i} className={m.mine ? "bubble me" : "bubble"}>
              <span style={{ whiteSpace: "pre-wrap" }}>{m.text.replace(/https?:\/\/\S+/g, "").trim()}</span>
              {m.link && !tell ? <a className="chip" href={m.link.url} target="_blank" rel="noreferrer">{m.link.label}</a> : null}
              {tell && tellCode ? <button className="chip" onClick={() => onTell(tellCode[1] ?? tellCode[2], tell)}>{m.link!.label}</button> : null}
              {!m.mine && /https?:\/\/\S+/.test(m.text) ? (() => {
                const url = m.text.match(/https?:\/\/\S+/)![0];
                return <span className="btn-row"><a className="chip" style={{ flex: 1 }} href={url} target="_blank" rel="noreferrer">Open receipt</a><CopyButton value={url} /></span>;
              })() : null}
              {m.buttons?.map((b) => (
                <button key={b.id} className="chip" onClick={() => send(b.id)} disabled={busy}>{b.title}</button>
              ))}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err ? <p className="error" style={{ margin: ".3rem .6rem" }}>{err}</p> : null}
      {sheet && contact ? (
        <div className="sheet" role="dialog" aria-label="Share a contact">
          <p className="eyebrow">Share a contact</p>
          <button className="row-btn" onClick={() => { setSheet(false); send(`[contact] +${contact.phone} ${contact.name} #${contact.currency}`, `Contact: ${contact.name}`); }}>
            <span className="avatar" aria-hidden>{contact.name[0]}</span><span style={{ flex: 1 }}><b>{contact.name}</b><small>+{contact.phone}</small></span>
          </button>
          <button className="btn-ghost wide" onClick={() => setSheet(false)}>Close</button>
        </div>
      ) : null}
      <form className="compose" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        {contact ? <button type="button" className="plus" aria-label="Share a contact" onClick={() => { haptic(); setSheet((v) => !v); }} disabled={busy}>+</button> : null}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={busy ? "StarSends is typing…" : "Message"} aria-label="Message" disabled={busy} />
        <button className="cta" type="submit" disabled={busy}>Send</button>
      </form>
    </div>
  );
}

export default function Chat() {
  // Each visitor gets their own pair of fictional 555-01xx numbers.
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [note, setNote] = useState<{ at: number; code: string; text: string } | null>(null);
  const [country, setCountry] = useState<string>("MX");
  const cur = COUNTRIES.find((c) => c.iso === country)?.code ?? "MXN";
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
      <div className="chips" role="radiogroup" aria-label="Your friend gets paid in">
        {COUNTRIES.map((c) => (
          <button key={c.iso} type="button" role="radio" aria-checked={country === c.iso} className={`chip-pick ${country === c.iso ? "on" : ""}`}
            onClick={() => { haptic(); setCountry(c.iso); }}>
            <span aria-hidden>{c.flag}</span> {c.country}
          </button>
        ))}
      </div>
      <p><small>Easiest: tap <b>+</b> in your StarSends chat, share your friend&apos;s contact, then tap an amount. Or type it:</small></p>
      <div className="copyline">
        <small style={{ flex: 1 }}>Try <span className="code-inline">send 5 to +{pair[1]} {cur.toLowerCase()}</span></small>
        <CopyButton value={`send 5 to +${pair[1]} ${cur.toLowerCase()}`} />
      </div>
      <div className="copyline">
        <small style={{ flex: 1 }}>Or by WhatsApp username <span className="code-inline">send 5 to @demo.friend{pair[1].slice(1, 4)}{pair[1].slice(-2)} {cur.toLowerCase()}</span></small>
        <CopyButton value={`send 5 to @demo.friend${pair[1].slice(1, 4)}${pair[1].slice(-2)} ${cur.toLowerCase()}`} />
      </div>
      <div className="phones">
        <Phone name="You (sender)" phone={pair[0]} username={`you${pair[0].slice(1, 4)}${pair[0].slice(-2)}`} other="your friend" onTell={(code, text) => { haptic(); setNote({ at: Date.now(), code, text }); }} inject={null} contact={{ name: "Your friend", phone: pair[1], currency: cur }} />
        <Phone name="Your friend (receiver)" phone={pair[1]} username={`friend${pair[1].slice(1, 4)}${pair[1].slice(-2)}`} other={`+${pair[0]}`} onTell={() => undefined} inject={null} note={note} />
      </div>
      <p><small>Has your friend said hi to StarSends? Then StarSends tells them itself. If not, you tell them in one tap.</small></p>
      <p><small>Real numbers pick the money from their country code. Demo numbers name it at the end. Demo usernames start with demo.</small></p>
      <p><small>Demo numbers and Stellar test network. No real money moves.</small></p>
    </>
  );
}
