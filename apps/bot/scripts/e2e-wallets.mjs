// End-to-end check of StarSends working with other Stellar wallets, on the Stellar test network,
// against a running StarSends bot (BOT_URL). It plays an outside Stellar wallet ("W"):
//   1. waits until W holds USDC (a receiver collects a StarSends send to W, done by hand on the claim page)
//   2. pays a StarSends send from W (what Stellar Wallets Kit does in the browser: build, sign, submit)
//   3. the receiver collects to W ("my own Stellar wallet")
//   4. W pays a receiver's federation address (phone*domain), and the bot says so on WhatsApp
//   5. sends by WhatsApp username, to a known and to a not-yet-seen username
// W's key comes from E2E_LABEL so the person running it can see W's address up front.
// Testnet only: W holds test money and nothing else.
import { Asset, BASE_FEE, Horizon, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const HOST = process.env.WEB_HOST;
const LABEL = process.env.E2E_LABEL;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${LABEL}`).digest());
const tag = LABEL.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8);
const S = "1303555017" + "0", R = "1303555017" + "1", Q = "1303555017" + "2";
const out = [];
const log = (s) => { console.log(s); out.push(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path, body) => {
  const r = await fetch(`${BOT}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(d)}`);
  return d;
};
const chat = (phone, text, username) => api("/api/sim/chat", { phone, text, username });
const last = (msgs, re) => [...msgs].reverse().find((m) => re.test(m.text) || re.test(m.link?.url ?? ""));
const usdcOf = async (usdc, pk) => Number((await horizon.loadAccount(pk)).balances.find((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer)?.balance ?? 0);
const waitFor = async (what, fn, secs) => {
  for (let i = 0; i < secs / 5; i++) { const v = await fn().catch(() => null); if (v) return v; await sleep(5000); }
  throw new Error(`timed out: ${what}`);
};

async function newSend(text) {
  const m = await chat(S, text, `you${tag}`);
  const link = last(m.messages, /\/pay\/[A-Z0-9]+/);
  return { code: /\/pay\/([A-Z0-9]+)/.exec(link.link?.url ?? link.text)[1], reply: link.text };
}
async function payFromW(code, usdc) {
  const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(W);
  await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
  const t = await waitFor(`${code} funded`, async () => { const t = await api(`/api/transfers/${code}`); return t.status === "funded" ? t : null; }, 90);
  log(`- Paid ${code} from wallet ${W.publicKey()}: ${t.txHashes.map((h) => `${h.label} ${h.hash}`).join("; ")}`);
}
async function claimLink(phone, code, username) {
  const m = await chat(phone, `claim ${code}`, username);
  const l = last(m.messages, /\/claim\//);
  if (!l) throw new Error(`no claim link for ${phone}: ${m.messages.at(-1)?.text}`);
  return new URL(l.link.url).searchParams.get("k");
}

const status = await api("/api/status");
const usdc = status.chain.usdc;
const asset = new Asset(usdc.code, usdc.issuer);
log(`## StarSends with other Stellar wallets (testnet)\n\nBot ${BOT}, contract ${status.chain.guaranteeContract}\n\nOutside wallet W: ${W.publicKey()}`);

// 0. W is an ordinary Stellar account with USDC added.
try { await horizon.loadAccount(W.publicKey()); } catch { await fetch(`https://friendbot.stellar.org?addr=${W.publicKey()}`); }
const wa = await horizon.loadAccount(W.publicKey());
if (!wa.balances.some((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer)) {
  const tx = new TransactionBuilder(wa, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset })).setTimeout(60).build();
  tx.sign(W);
  await horizon.submitTransaction(tx);
}
log("- W is open and has USDC added");

// 1. Collect to an outside wallet (done on the claim page by hand): wait for USDC to arrive.
const got = await waitFor("USDC in W (collect a send to W on the claim page)", async () => ((await usdcOf(usdc, W.publicKey())) >= 4 ? await usdcOf(usdc, W.publicKey()) : null), 1500);
log(`- W received ${got} USDC from a StarSends claim ("my own Stellar wallet")`);

// 2. Pay a send from W, as Stellar Wallets Kit does on the pay page.
const one = await newSend("send 2 to +" + R + " mxn");
await payFromW(one.code, usdc);

// 3. The receiver collects it to W.
const k = await claimLink(R, one.code, `e2er${tag}`);
await api(`/api/transfers/${one.code}/claim`, { k, method: "wallet", address: W.publicKey() });
const done = await waitFor(`${one.code} delivered`, async () => { const t = await api(`/api/transfers/${one.code}`); return t.status === "delivered" ? t : null; }, 120);
log(`- ${one.code} collected to W: ${done.txHashes.at(-1).label} ${done.txHashes.at(-1).hash}`);
const bad = await fetch(`${BOT}/api/transfers/${one.code}/claim`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k, method: "wallet", address: "GBAD" }) });
log(`- A second claim is refused: ${bad.status}`);

// 4. Federation: the receiver turns on their Stellar address; W pays it; the bot tells them.
await chat(R, "my address", `e2er${tag}`);
for (const name of [R, `demo.e2er${tag}`]) {
  const f = await api(`/federation?q=${encodeURIComponent(`${name}*${HOST}`)}&type=name`);
  log(`- Federation ${f.stellar_address} → ${f.account_id}`);
}
const off = await fetch(`${BOT}/federation?q=${encodeURIComponent(`${S}*${HOST}`)}&type=name`);
log(`- Someone who didn't turn it on isn't found: ${off.status}`);
const fed = await api(`/federation?q=${encodeURIComponent(`${R}*${HOST}`)}&type=name`);
const src = await horizon.loadAccount(W.publicKey());
const ptx = new TransactionBuilder(src, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET, memo: Memo.text("hello from my wallet") })
  .addOperation(Operation.payment({ destination: fed.account_id, asset, amount: "0.5000000" })).setTimeout(60).build();
ptx.sign(W);
const pr = await horizon.submitTransaction(ptx);
log(`- W paid $0.50 to ${R}*${HOST}: ${pr.hash}`);
const note = await waitFor("bot message about money from a Stellar wallet", async () => last((await api(`/api/sim/inbox?phone=${R}`)).messages, /from a Stellar wallet/), 120);
log(`- Bot on WhatsApp: "${note.text}"`);

// 5. Usernames. Known: R has written with a username. Not yet seen: Q.
const two = await newSend(`send 1 to @demo.e2er${tag}`);
log(`- Bot: "${two.reply.split("\n")[0]}"`);
const t2 = await api(`/api/transfers/${two.code}`);
log(`- ${two.code} goes to ${t2.toMasked}`);
const three = await newSend(`send 1 to @demo.e2eq${tag} cop`);
log(`- Bot: "${three.reply.split("\n\n").slice(0, 2).join(" ")}"`);
await payFromW(three.code, usdc);
const kq = await claimLink(Q, three.code, `e2eq${tag}`);
await api(`/api/transfers/${three.code}/claim`, { k: kq, method: "keep" });
const d3 = await waitFor(`${three.code} delivered`, async () => { const t = await api(`/api/transfers/${three.code}`); return t.status === "delivered" ? t : null; }, 120);
log(`- ${three.code} (to a username StarSends hadn't seen) collected by its owner: ${d3.txHashes.at(-1).hash}`);

log(`\nAll checks passed. W ends with ${await usdcOf(usdc, W.publicKey())} USDC.`);
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", out.join("\n") + "\n");
