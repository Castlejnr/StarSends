// End-to-end check of a person's usual place for money sent to them, on the Stellar test network,
// against a running StarSends bot (BOT_URL), with demo numbers and the test wallet W (testnet only):
//   1. the receiver collects once to W with "Send money to here from now on" ticked
//   2. the next send goes to W on its own: no claim, both sides told, receipt marks it
//   3. "default keep" in the chat: the next send lands in their StarSends balance on its own
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
const area = String(200 + Math.floor(Math.random() * 700));
const S = `1${area}5550183`, R = `1${area}5550184`;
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
async function send() {
  const m = await chat(S, `send 1 to +${R} mxn`);
  const l = last(m.messages, /\/pay\/[A-Z0-9]+/);
  const code = /\/pay\/([A-Z0-9]+)/.exec(l.link.url)[1];
  const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(W);
  await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
  return code;
}
const delivered = (code) => waitFor(`${code} delivered`, async () => { const t = await api(`/api/transfers/${code}`); return t.status === "delivered" ? t : null; }, 150);

log(`## A usual place for money sent to you (testnet)\n\nBot ${BOT}. Sender +${S}, receiver +${R}, wallet W ${W.publicKey()}`);
await chat(R, "hi");
// 1. First collect, remembered.
const one = await send();
const msg = await waitFor("receiver's message", async () => last(await inbox(R), new RegExp(`claim/${one}`)), 90);
await api(`/api/transfers/${one}/claim`, { k: new URL(msg.link.url).searchParams.get("k"), method: "wallet", address: W.publicKey(), remember: true });
const t1 = await delivered(one);
log(`- ${one}: collected to W by hand with "from now on" ticked: ${t1.txHashes.at(-1).hash}`);
const d = await chat(R, "my default");
log(`- Receiver types "my default": "${d.messages.at(-1).text.split(".")[0]}."`);
assert(/Stellar wallet GBHH/.test(d.messages.at(-1).text), "default is the wallet");
// 2. Next send goes there on its own.
const two = await send();
const t2 = await delivered(two);
assert(t2.autoPayout && t2.payout?.method === "wallet", "auto payout to wallet");
const rMsg = last(await inbox(R), /as you set/);
const sMsg = last(await inbox(S), /straight to the place they picked/);
assert(rMsg && sMsg, "both told");
assert(!last(await inbox(R), new RegExp(`claim/${two}`)), "no claim step");
log(`- ${two}: went to W on its own, no claim step: ${t2.txHashes.at(-1).hash}`);
log(`- Receiver: "${rMsg.text.split(". To change")[0]}."`);
log(`- Sender: "${sMsg.text.split(". If")[0]}."`);
// 3. Switch to keep as dollars from the chat.
await chat(R, "default keep");
const three = await send();
const t3 = await delivered(three);
assert(t3.autoPayout && t3.payout?.method === "keep", "auto payout kept as dollars");
log(`- ${three}: after "default keep", kept as dollars on its own: ${t3.txHashes.at(-1).hash}`);
await chat(R, "default ask");
log(`\nAll checks passed.`);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
