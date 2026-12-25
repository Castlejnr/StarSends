// End-to-end check of starting a send with no typing, on the Stellar test network, against a running
// StarSends bot (BOT_URL), with demo numbers and the test wallet W (testnet only):
//   1. "send" on its own asks who to
//   2. sharing a contact asks "How much to <name>?" with $5 / $10 / $20 buttons
//   3. tapping $5 starts the send
//   4. "send <name> 1" works by the name from the contact (paid from W, collected back to W), and "send" lists recent people
// It also tops up the test bot's treasury from W, which pays the card partner's fee on small card sends.
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
const area = String(200 + Math.floor(Math.random() * 700));
const S = `1${area}5550185`, R = `1${area}5550186`;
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
const last = (msgs, re) => [...msgs].reverse().find((m) => re.test(m.text) || re.test(m.link?.url ?? ""));
const waitFor = async (what, fn, secs) => {
  for (let i = 0; i < secs / 5; i++) { const v = await fn().catch(() => null); if (v) return v; await sleep(5000); }
  throw new Error(`timed out: ${what}`);
};
const assert = (ok, what) => { if (!ok) throw new Error(`failed: ${what}`); };

log(`## Starting a send with no typing (testnet)\n\nBot ${BOT}. Sender +${S}, receiver +${R}, wallet W ${W.publicKey()}`);
// Treasury top-up, so StarSends can pay the card partner's fee on small card sends.
const { chain } = await api("/api/status");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const usdc = new Asset(chain.usdc.code, chain.usdc.issuer);
const held = (await horizon.loadAccount(chain.treasury)).balances.find((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer);
if (Number(held?.balance ?? 0) < 1.5) {
  const acct = await horizon.loadAccount(W.publicKey());
  const tx = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.payment({ destination: chain.treasury, asset: usdc, amount: "2" })).setTimeout(60).build();
  tx.sign(W);
  const r = await horizon.submitTransaction(tx);
  log(`- Topped up the test treasury with 2 test USDC from W: ${r.hash}`);
} else log(`- Test treasury holds ${held.balance} test USDC`);

await chat(R, "hi");
const who = await chat(S, "send");
assert(/Who to\?/.test(who.text), "send asks who to");
log(`- "send": "${who.text.split("\n")[0]}"`);
const how = await chat(S, `[contact] +${R} Ana #MXN`);
assert(/How much to Ana\?/.test(how.text) && how.buttons?.map((b) => b.title).join(",") === "$5,$10,$20", "contact asks how much, with buttons");
log(`- Shared Ana's contact: "${how.text}" [${how.buttons.map((b) => b.title).join("] [")}]`);
const pay = await chat(S, "5");
assert(/Send \$5\.00 to Ana\./.test(pay.text) && pay.link, "tap $5 starts the send");
const code = /\/pay\/([A-Z0-9]+)/.exec(pay.link.url)[1];
log(`- Tapped $5: "${pay.text.split(".").slice(0, 2).join(".")}." (${code})`);
const t0 = await api(`/api/transfers/${code}`);
assert(t0.amountUsd === 5 && t0.currency === "MXN", "transfer is $5 to Ana in MXN");
// Pay a smaller one, by the contact's name, so W keeps enough test dollars for the other checks.
const byName = await chat(S, "send ana 1");
assert(/Send \$1\.00 to Ana\./.test(byName.text) && byName.link, "send by the contact's name");
const code2 = /\/pay\/([A-Z0-9]+)/.exec(byName.link.url)[1];
log(`- "send ana 1": "${byName.text.split(".").slice(0, 2).join(".")}." (${code2})`);
const { xdr } = await api(`/api/transfers/${code2}/wallet/build`, { account: W.publicKey() });
const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(W);
await api(`/api/transfers/${code2}/wallet/submit`, { xdr: tx.toXDR() });
const msg = await waitFor("receiver's message", async () => last(await inbox(R), new RegExp(`claim/${code2}`)), 90);
await api(`/api/transfers/${code2}/claim`, { k: new URL(msg.link.url).searchParams.get("k"), method: "wallet", address: W.publicKey() });
const t1 = await waitFor(`${code2} delivered`, async () => { const t = await api(`/api/transfers/${code2}`); return t.status === "delivered" ? t : null; }, 150);
log(`- Paid from W and collected back to W: ${t1.txHashes.at(-1).hash}`);
const list = await chat(S, "send");
assert(list.buttons?.some((b) => b.title === "Ana") && list.buttons?.some((b) => b.title === "Someone new"), "recent people list");
log(`- "send" again: a list with [${list.buttons.map((b) => b.title).join("] [")}]`);
const again = await chat(S, list.buttons.find((b) => b.title === "Ana").id);
assert(/How much to Ana\?/.test(again.text), "tap a recent person");
log(`- Tapped Ana in the list: "${again.text}"`);
log(`\nAll checks passed.`);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
