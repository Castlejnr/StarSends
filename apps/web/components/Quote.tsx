"use client";
import { useEffect, useState } from "react";
import { CLIENT_API as API } from "../lib/api";
import { Money } from "./ui";

interface Q { usd: number; fee: number; currency: string; rate: number; gets: number; contractId: string }
const fmt = (n: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n);

/** Type an amount, see what they get. The rate is read live from the guarantee contract on Stellar. */
export function Quote() {
  const [usd, setUsd] = useState("50");
  const [q, setQ] = useState<Q | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    const n = Number(usd);
    if (!API || !(n > 0)) return;
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`${API}/api/quote?usd=${n}`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        setQ(await r.json());
        setErr(false);
      } catch {
        setErr(true);
      }
    }, 250);
    return () => clearTimeout(id);
  }, [usd]);

  return (
    <div className="quote">
      <label className="quote-row">
        <span>You send</span>
        <span className="quote-in">
          <span>$</span>
          <input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value.replace(/[^\d.]/g, "").slice(0, 7))} aria-label="Amount in dollars" />
        </span>
      </label>
      <div className="quote-row">
        <span>They get</span>
        <b className="quote-out">{q ? <Money>{`${fmt(q.gets)} ${q.currency}`}</Money> : <span className="skel" style={{ display: "inline-block", width: "7rem", height: "1.6rem" }} />}</b>
      </div>
      <p className="quote-note">
        {err ? "Couldn't read the rate just now." : q ? <>1% fee · 1 USD = {fmt(q.rate)} {q.currency}, read live from the{" "}
          <a href={`https://stellar.expert/explorer/testnet/contract/${q.contractId}`} target="_blank" rel="noreferrer">guarantee contract</a></> : "Reading the rate…"}
      </p>
    </div>
  );
}
