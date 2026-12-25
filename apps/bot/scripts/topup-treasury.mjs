// Tops up a StarSends bot's treasury (BOT_URL) with test USDC from the test wallet W, on the Stellar
// test network only. The treasury pays the card partner's fee on small card sends.
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const BOT = process.env.BOT_URL.replace(/\/$/, "");
const AMOUNT = process.env.TOPUP_USD ?? "3";
const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
// The bot may be starting (for example just after a new version went live): wait for its chain.
let status = {};
for (let i = 0; i < 12 && !status.chain; i++) {
  status = await (await fetch(`${BOT}/api/status`)).json().catch(() => ({}));
  if (!status.chain) await new Promise((r) => setTimeout(r, 10_000));
}
if (status.network !== "testnet") throw new Error("testnet only");
const { chain } = status;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const usdc = new Asset(chain.usdc.code, chain.usdc.issuer);
const bal = async (a) => Number((await horizon.loadAccount(a)).balances.find((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer)?.balance ?? 0);
const before = await bal(chain.treasury);
const acct = await horizon.loadAccount(W.publicKey());
const tx = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.payment({ destination: chain.treasury, asset: usdc, amount: AMOUNT })).setTimeout(60).build();
tx.sign(W);
const r = await horizon.submitTransaction(tx);
const lines = [`## Treasury top-up (testnet)`, ``, `Bot ${BOT}, treasury ${chain.treasury}`, `- Before: ${before} test USDC`, `- Sent ${AMOUNT} test USDC from W: ${r.hash}`, `- After: ${await bal(chain.treasury)} test USDC`, `- W now holds ${await bal(W.publicKey())} test USDC`];
console.log(lines.join("\n"));
appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", lines.join("\n") + "\n");
