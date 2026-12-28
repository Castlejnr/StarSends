"use client";
import { useEffect, useState } from "react";
import { Money } from "./ui";

/** A round badge for a person, like the contact circles in Cash App and Revolut. */
export function Avatar({ who, size = 44 }: { who: string; size?: number }) {
  const digits = who.replace(/\D/g, "");
  // A WhatsApp username shows its first letter; a number its last two digits.
  const name = who.startsWith("@") ? who.slice(1).replace(/^demo\./, "") : "";
  const seed = name ? [...name].reduce((a, c) => a + c.charCodeAt(0), 0) : Number(digits.slice(-4) || "0");
  const hue = (seed * 47) % 360;
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${hue} 55% 45%)` }} aria-hidden>
      {name ? name[0].toUpperCase() : digits.slice(-2) || "?"}
    </span>
  );
}

export function Person({ label, who, self = false }: { label: string; who: string; self?: boolean }) {
  return (
    <div className="person">
      {self ? <span className="avatar" style={{ width: 44, height: 44, background: "var(--cta)" }} aria-hidden>★</span> : <Avatar who={who} />}
      <div>
        <small>{label}</small>
        <div className={self ? "person-who" : "person-who mono-inline"}>{who}</div>
      </div>
    </div>
  );
}

/** Every number before it moves, the way Wise lays out a quote. */
export function Breakdown({ rows }: { rows: { label: string; value: string; strong?: boolean; money?: boolean }[] }) {
  return (
    <dl className="breakdown">
      {rows.map((r) => (
        <div key={r.label} className={r.strong ? "strong" : ""}>
          <dt>{r.label}</dt>
          <dd>{r.money === false ? r.value : <Money>{r.value}</Money>}</dd>
        </div>
      ))}
    </dl>
  );
}

const left = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d} day${d > 1 ? "s" : ""} ${h} h`;
  if (h > 0) return `${h} h ${mm} min`;
  return `${mm} min`;
};

/** Time left before an uncollected send goes back, like Telegram Wallet's auto-return. */
export function TimeLeft({ deadline }: { deadline: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  // Same width on server and client, so nothing jumps when the time appears.
  return <span className="tabular">{now == null ? "…" : left(deadline * 1000 - now)}</span>;
}
