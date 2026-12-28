// Checks the newer payout countries end to end on the test bot: a send to Brazil (BRL, bank payout)
// and one to Ecuador (USD, collected to a Stellar wallet), both paid from the outside test wallet
// that e2e-wallets.mjs uses. Testnet only.
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
const S = "13035550180";
const out = [];
const log = (s) => { console.log(s); out.push(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path, body) => {
  const r = await fetch(`${BOT}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(d)}`);
  return d;
};
const chat = (phone, text) => api("/api/sim/chat", { phone, text });
const last = (msgs, re) => [...msgs].reverse().find((m) => re.test(m.text) || re.test(m.link?.url ?? ""));
const until = async (code, status) => {
  for (let i = 0; i < 30; i++) { const t = await api(`/api/transfers/${code}`); if (t.status === status) return t; await sleep(5000); }
  throw new Error(`${code} never reached ${status}`);
};

const status = await api("/api/status");
log(`## New payout countries on the test bot\n\nPartners: ${Object.keys(status.chain.payoutPartners).join(", ")}`);
for (const [to, cur, payout] of [["13035550181", "brl", "bank"], ["13035550182", "usd", "wallet"], ["13035550183", "ngn", "bank"]]) {
  const q = await api(`/api/quote?usd=1&currency=${cur.toUpperCase()}`);
  log(`- Quote $1 to ${cur.toUpperCase()}: rate ${q.rate}, they get ${q.gets}`);
  const m = await chat(S, `send 1 to +${to} ${cur}`);
  const l = last(m.messages, /\/pay\/[A-Z0-9]+/);
  const code = /\/pay\/([A-Z0-9]+)/.exec(l.link.url)[1];
  log(`- Bot: "${l.text.split("\n")[0]}"`);
  const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(W);
  await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
  const f = await until(code, "funded");
  log(`- ${code} locked at rate ${f.quotedRate}: ${f.txHashes.find((h) => h.label.startsWith("Money locked")).hash}`);
  const c = await chat(to, `claim ${code}`);
  const k = new URL(last(c.messages, /\/claim\//).link.url).searchParams.get("k");
  if (payout === "bank") {
    const acct = { NGN: "0123456789", MXN: "012180001234567891", ARS: "0110599520000012345678" }[f.currency] ?? "0123456789";
    const bad = await fetch(`${BOT}/api/transfers/${code}/name-check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k, account: "12", provider: "Test bank" }) });
    if (bad.ok) throw new Error("name check took a short number");
    const nc = await api(`/api/transfers/${code}/name-check`, { k, account: acct, provider: "Test bank" });
    if (!nc.name || !nc.simulated) throw new Error("name check gave no name");
    log(`- ${code} name check: ${nc.name} at ${nc.bank} (simulated; mainnet: ${nc.via})`);
  }
  await api(`/api/transfers/${code}/claim`, payout === "bank" ? { k, method: "bank", account: { NGN: "0123456789", MXN: "012180001234567891", ARS: "0110599520000012345678" }[f.currency] ?? "0123456789", provider: "Test bank", name: "Test Receiver" } : { k, method: "wallet", address: W.publicKey() });
  const d = await until(code, "delivered");
  log(`- ${code} delivered (${payout}): ${d.txHashes.at(-1).label} ${d.txHashes.at(-1).hash}`);
  log(`- Receiver's message: "${last((await api(`/api/sim/inbox?phone=${to}`)).messages, /Done/).text.split("\n")[0]}"`);
}
log("\nAll checks passed.");
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
