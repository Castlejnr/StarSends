"use client";
import { useState } from "react";
import { haptic } from "./ui";

type M = "ask" | "keep" | "bank" | "wallet";

/** Where money sent to this person goes on its own. One tap to change it. */
export function DefaultPayout({ current, save }: { current: { method: string; label: string } | null; save: (b: object) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [m, setM] = useState<M>((current?.method as M) ?? "ask");
  const [bank, setBank] = useState({ account: "", provider: "", name: "" });
  const [w, setW] = useState({ address: "", memo: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const opts: [M, string, string][] = [
    ["ask", "Ask me each time", "Money waits until you pick where it goes"],
    ["keep", "Keep as dollars", "Stays in your StarSends balance"],
    ["bank", "Bank or mobile money", "Paid out in your local money"],
    ["wallet", "My own Stellar wallet", "USDC to LOBSTR, Vesseo, Beans, Varial, xBull"],
  ];
  return (
    <section aria-label="Where money sent to you goes">
      <p className="eyebrow">Where money sent to you goes</p>
      <p className="hint" style={{ textAlign: "left" }}>Optional. With a usual place, money goes there on its own. Without one, it waits until you choose.</p>
      {!editing ? (
        <div className="copyline">
          <span style={{ flex: 1 }}><b>{current ? current.label : "Ask me each time"}</b></span>
          <button className="btn-ghost" onClick={() => { haptic(); setEditing(true); }}>Change</button>
        </div>
      ) : (
        <form onSubmit={async (e) => {
          e.preventDefault(); haptic(); setBusy(true); setErr("");
          try { await save({ method: m, ...(m === "bank" ? bank : m === "wallet" ? w : {}) }); setEditing(false); } catch (x) { setErr((x as Error).message); }
          setBusy(false);
        }}>
          <div className="choice" role="radiogroup" aria-label="Where it goes">
            {opts.map(([id, a, b]) => (
              <button key={id} type="button" role="radio" aria-checked={m === id} className={`choice-row ${m === id ? "on" : ""}`} onClick={() => { haptic(); setM(id); }}>
                <b>{a}</b><small>{b}</small>
              </button>
            ))}
          </div>
          {m === "bank" ? (
            <>
              <label>Account or mobile money number<input value={bank.account} onChange={(e) => setBank({ ...bank, account: e.target.value })} required inputMode="numeric" autoComplete="off" /></label>
              <label>Bank or provider<input value={bank.provider} onChange={(e) => setBank({ ...bank, provider: e.target.value })} required /></label>
              <label>Name on the account<input value={bank.name} onChange={(e) => setBank({ ...bank, name: e.target.value })} required autoComplete="name" /></label>
            </>
          ) : m === "wallet" ? (
            <>
              <label>Stellar address<input value={w.address} onChange={(e) => setW({ ...w, address: e.target.value.trim() })} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="G… or name*lobstr.co" /></label>
              <label>Memo, only if your wallet or exchange gave you one<input value={w.memo} onChange={(e) => setW({ ...w, memo: e.target.value.trim() })} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
            </>
          ) : null}
          {err ? <p className="error" role="alert">{err}</p> : null}
          <div className="btn-row">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => setEditing(false)}>Back</button>
            <button className="cta" type="submit" disabled={busy} aria-busy={busy}>{busy ? <><span className="spin" aria-hidden /> Saving…</> : "Save"}</button>
          </div>
        </form>
      )}
    </section>
  );
}
