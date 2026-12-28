// Checks the sender's send summary shows dollars only (no receiver amount, no rate), like the film.
const BOT = process.env.BOT_URL.replace(/\/$/, "");
const area = String(200 + Math.floor(Math.random() * 700));
const S = `1${area}5550185`, R = `1${area}5550186`;
const api = async (path, body) => {
  const r = await fetch(`${BOT}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} ${r.status}`); return d;
};
await api("/api/sim/chat", { phone: R, text: "hi" });
const m = await api("/api/sim/chat", { phone: S, text: `send 10 to +${R} ngn` });
const text = m.messages.map((x) => x.text).join("\n---\n");
console.log(text);
const summary = m.messages.find((x) => /^Send \$10\.00 to/.test(x.text));
if (!summary) throw new Error("no summary");
if (/NGN|They get|rate/i.test(summary.text)) throw new Error("summary shows the receiver's money: " + summary.text);
const code = /\/pay\/([A-Z0-9]+)/.exec(JSON.stringify(m.messages))?.[1];
const t = await api(`/api/transfers/${code}`);
console.log("transfer", code, t.status, t.amountUsd);
console.log("PASS: summary is dollars only");
