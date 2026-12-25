// End-to-end check that the receiver hears about money with no forwarding, on the Stellar test network,
// against a running StarSends bot (BOT_URL), using demo numbers and the test wallet W (testnet only):
//   1. a receiver who has written to StarSends gets the bot's own message as soon as the sender pays
//   2. a first-time receiver: the sender gets one "Tell on WhatsApp" tap into their chat with the friend,
//      and the friend saying "hi" to StarSends shows the money with no code to type
// Both sends are collected to W, so W keeps its test dollars.
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
const area = String(200 + Math.floor(Math.random() * 700));
const S = `1${area}5550180`, K = `1${area}5550181`, N = `1${area}5550182`;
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
const inbox = async (phone) => (await api(`/api/sim/inbox?phone=${phone}`)).messages;
const last = (msgs, re) => [...msgs].reverse().find((m) => re.test(m.text) || re.test(m.link?.url ?? ""));
const waitFor = async (what, fn, secs) => {
  for (let i = 0; i < secs / 5; i++) { const v = await fn().catch(() => null); if (v) return v; await sleep(5000); }
  throw new Error(`timed out: ${what}`);
};
const assert = (ok, what) => { if (!ok) throw new Error(`failed: ${what}`); };

async function send(to) {
  const m = await chat(S, `send 1 to +${to} mxn`);
  const l = last(m.messages, /\/pay\/[A-Z0-9]+/);
  return { code: /\/pay\/([A-Z0-9]+)/.exec(l.link.url)[1], reply: l.text };
}
async function payFromW(code) {
  const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(W);
  await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
  await waitFor(`${code} funded`, async () => ((await api(`/api/transfers/${code}`)).status === "funded" ? true : null), 90);
}
async function collect(code, claimMsg) {
  const k = new URL(claimMsg.link.url).searchParams.get("k");
  await api(`/api/transfers/${code}/claim`, { k, method: "wallet", address: W.publicKey() });
  const t = await waitFor(`${code} delivered`, async () => { const t = await api(`/api/transfers/${code}`); return t.status === "delivered" ? t : null; }, 120);
  return t.txHashes.at(-1).hash;
}

const status = await api("/api/status");
log(`## Telling the receiver with no forwarding (testnet)\n\nBot ${BOT}, contract ${status.chain.guaranteeContract}. Sender +${S}, wallet W ${W.publicKey()}`);

// 1. Known receiver.
await chat(K, "hi");
const one = await send(K);
log(`- Send ${one.code} to +${K} (has written to StarSends). Bot: "${one.reply.split("\n\n").at(-2)}"`);
assert(/I'll tell .* on WhatsApp as soon as you pay/.test(one.reply), "sender told the bot will message the receiver");
await payFromW(one.code);
const toK = await waitFor("bot message to the receiver", async () => last(await inbox(K), new RegExp(`claim/${one.code}`)), 60);
log(`- Receiver got the bot's own message, nothing typed: "${toK.text.split(".")[0]}." with button "${toK.link.label}"`);
const sK = last(await inbox(S), /Paid/);
log(`- Sender: "${sK.text.split(". ").slice(0, 2).join(". ")}."`);
assert(/I've told them on WhatsApp/.test(sK.text), "sender told the receiver was messaged");
log(`- Collected to W: ${await collect(one.code, toK)}`);

// 2. First-time receiver.
const two = await send(N);
log(`- Send ${two.code} to +${N} (never wrote to StarSends). Bot: "${two.reply.split("\n\n").at(-2)}"`);
assert(/tell them in one tap/.test(two.reply), "sender told about the one tap");
await payFromW(two.code);
const sN = await waitFor("sender's one-tap message", async () => last(await inbox(S), new RegExp(`wa\\.me/${N}`)), 60);
const note = decodeURIComponent(sN.link.url.split("?text=")[1]);
log(`- Sender's button "${sN.link.label}" opens wa.me/${N} with the note: "${note.split(": ")[0]}"`);
assert(note.includes(`claim%20${two.code}`), "note carries the claim link");
assert(!(await inbox(N)).length, "bot did not message a first-time receiver");
const hi = await chat(N, "hi");
const toN = last(hi.messages, new RegExp(`claim/${two.code}`));
assert(toN, "hi shows the money waiting");
log(`- Receiver says "hi": "${toN.text.split(".")[0]}." with button "${toN.link.label}"`);
log(`- Collected to W: ${await collect(two.code, toN)}`);

log(`\nAll checks passed.`);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
