// End-to-end check that payouts don't stall when several receivers of the same payout partner
// collect at the same moment (testnet only, demo numbers, test wallet W):
//   1. three senders each send $1 in MXN (one payout partner), paid from W
//   2. all three receivers collect at once: two to W's Stellar wallet, one to a test bank account
//   3. all three must be delivered, each with its accept and confirm on chain
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
const area = String(200 + Math.floor(Math.random() * 700));
const pairs = [0, 1, 2].map((i) => ({ S: `1${area}55501${70 + 2 * i}`, R: `1${area}55501${71 + 2 * i}` }));
const out = [];
const log = (s) => { console.log(s); out.push(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path, body) => {
  const r = await fetch(`${BOT}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(d)}`);
  return d;
};
const chat = async (phone, text) => (await api("/api/sim/chat", { phone, text })).messages.at(-1);
const inbox = async (phone) => (await api(`/api/sim/inbox?phone=${phone}`)).messages;
const waitFor = async (what, fn, secs) => {
  for (let i = 0; i < secs / 5; i++) { const v = await fn().catch(() => null); if (v) return v; await sleep(5000); }
  throw new Error(`timed out: ${what}`);
};

log(`## Payouts at the same moment, one payout partner (testnet)\n\nBot ${BOT}. Wallet W ${W.publicKey()}`);
for (const p of pairs) {
  await chat(p.R, "hi");
  const m = await chat(p.S, `send 1 to +${p.R} mxn`);
  p.code = /\/pay\/([A-Z0-9]+)/.exec(m.link.url)[1];
  const { xdr } = await api(`/api/transfers/${p.code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(W);
  await api(`/api/transfers/${p.code}/wallet/submit`, { xdr: tx.toXDR() });
  const msg = await waitFor(`${p.code} receiver's message`, async () => [...await inbox(p.R)].reverse().find((x) => (x.link?.url ?? "").includes(`claim/${p.code}`)), 120);
  p.k = new URL(msg.link.url).searchParams.get("k");
  log(`- ${p.code}: $1 to +${p.R} in MXN, paid from W and locked`);
}
log(`- All three receivers collect at the same moment`);
await Promise.all(pairs.map((p, i) => api(`/api/transfers/${p.code}/claim`, i < 2
  ? { k: p.k, method: "wallet", address: W.publicKey() }
  : { k: p.k, method: "bank", account: "012180001234567891", provider: "Banco Azul", name: "Test Receiver" })));
const t0 = Date.now();
const done = await Promise.all(pairs.map((p) => waitFor(`${p.code} delivered`, async () => {
  const t = await api(`/api/transfers/${p.code}`); return t.status === "delivered" ? t : null;
}, 240)));
for (const [i, t] of done.entries()) {
  const code = pairs[i].code;
  const steps = t.txHashes.map((h) => h.label);
  if (!steps.includes("Payout partner accepted") || !steps.includes("Delivery confirmed, contract paid out")) throw new Error(`failed: ${code} is missing a step`);
  log(`- ${code} delivered (${t.payout?.method}): accepted ${t.txHashes.find((h) => h.label === "Payout partner accepted").hash.slice(0, 10)}…, confirmed ${t.txHashes.find((h) => h.label === "Delivery confirmed, contract paid out").hash.slice(0, 10)}…`);
}
log(`- All three delivered within ${Math.round((Date.now() - t0) / 1000)} s`);
// Payouts that stalled on an older server (CHECK_CODES) should be finished by the new one on its own.
for (const code of (process.env.CHECK_CODES ?? "").split(",").filter(Boolean)) {
  const t = await waitFor(`${code} finished`, async () => { const t = await api(`/api/transfers/${code}`); return t.status === "delivered" ? t : null; }, 120);
  log(`- ${code}, stalled before the fix, is now delivered (${t.payout?.method})`);
}
log(`\nAll checks passed.`);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
