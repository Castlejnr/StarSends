import { CURRENCIES, PAYOUT_CODES } from "./currencies.js";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { TEST_ANCHOR } from "./anchor.js";
import type { Config } from "./config.js";
import { GuaranteeClient, Soroban, args } from "./contract.js";
import type { Store } from "./store.js";

/**
 * Everything StarSends needs on Stellar testnet, set up by the server itself on
 * first start: its own accounts, the payment partner's account, a price feed and
 * the guarantee contract. The ids are saved, so later starts reuse them.
 */
export interface Chain {
  soroban: Soroban;
  horizon: Horizon.Server;
  admin: Keypair;
  partner: Keypair; // stands in for the licensed payout partner on testnet (the first currency's)
  partners: Record<string, Keypair>; // one payout partner per currency, as the contract registers one currency per partner
  partnerFor(currency: string): Keypair;
  treasury: Keypair;
  usdc: Asset;
  tokenId: string;
  oracleId: string;
  guarantee: GuaranteeClient;
}

interface Saved {
  contractId: string;
  oracleId: string;
  tokenId: string;
  oracleMock: boolean;
  txs: string[];
  createdAt: number;
}

/** The encryption key for users' phrases. Set MASTER_KEY in production; otherwise one is made once and kept on the volume. */
export function masterKey(cfg: Config): string {
  if (cfg.MASTER_KEY) return cfg.MASTER_KEY;
  const file = process.env.MASTER_KEY_FILE ?? "/data/master.key";
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  mkdirSync(dirname(file), { recursive: true });
  const key = randomBytes(32).toString("hex");
  writeFileSync(file, key, { mode: 0o600 });
  console.warn(`[setup] MASTER_KEY not set; generated one at ${file}`);
  return key;
}

/** Service keys derived from the master key, so they survive restarts without extra secrets. */
const derive = (master: string, label: string) =>
  Keypair.fromRawEd25519Seed(createHmac("sha256", Buffer.from(master, "hex")).update(`starsends:${label}`).digest());

async function fund(horizon: Horizon.Server, kp: Keypair) {
  try {
    await horizon.loadAccount(kp.publicKey());
  } catch {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
    if (!r.ok) throw new Error(`friendbot ${r.status} for ${kp.publicKey()}`);
  }
}

export async function trustline(horizon: Horizon.Server, kp: Keypair, asset: Asset) {
  const acct = await horizon.loadAccount(kp.publicKey());
  if (acct.balances.some((b: any) => b.asset_code === asset.code && b.asset_issuer === asset.issuer)) return;
  const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(60)
    .build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}

const REFLECTOR_FX = "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W";
// Mock prices per currency live in currencies.ts (only used by the labelled mock feed).

export async function bootstrap(cfg: Config, store: Store, master: string): Promise<Chain> {
  const horizon = new Horizon.Server(cfg.HORIZON_URL);
  const soroban = new Soroban(cfg.SOROBAN_RPC_URL);
  const admin = derive(master, "admin");
  const partner = derive(master, "partner");
  // The first currency keeps the original partner key, so existing transfers keep working.
  const partners: Record<string, Keypair> = Object.fromEntries(
    PAYOUT_CODES.map((code) => [code, code === cfg.PAYOUT_CURRENCY ? partner : derive(master, `partner-${code}`)]),
  );
  const treasury = derive(master, "treasury");
  const usdc = new Asset("USDC", process.env.USDC_ISSUER ?? TEST_ANCHOR.usdcIssuer);

  const partnerKeys = [...new Set(Object.values(partners))];
  for (const kp of [admin, treasury, ...partnerKeys]) await fund(horizon, kp);
  for (const kp of [treasury, ...partnerKeys]) await trustline(horizon, kp, usdc);
  console.log(`[setup] admin ${admin.publicKey()} partner ${partner.publicKey()} treasury ${treasury.publicKey()}`);

  let saved = await store.getMeta<Saved>("chain");
  if (cfg.GUARANTEE_CONTRACT_ID && saved?.contractId !== cfg.GUARANTEE_CONTRACT_ID) saved = null; // operator pinned another one
  if (!saved) {
    const txs: string[] = [];
    const tokenId = await soroban.ensureAssetContract(admin, usdc);
    const wasmDir = process.env.WASM_DIR ?? join(process.cwd(), "wasm");
    let oracleId = REFLECTOR_FX;
    let oracleMock = false;
    try {
      // Reflector's Asset enum: Other(Symbol) is encoded as [Symbol("Other"), Symbol(code)].
      const r = await soroban.view(admin.publicKey(), REFLECTOR_FX, "lastprice", [
        xdr.ScVal.scvVec([args.sym("Other"), args.sym(cfg.PAYOUT_CURRENCY)]),
      ]);
      if (!r) throw new Error("no price");
    } catch {
      oracleMock = true;
    }
    if (oracleMock) {
      const o = await soroban.deploy(admin, readFileSync(join(wasmDir, "starsends_mock_oracle.wasm")), [args.addr(admin.publicKey())], "price feed");
      oracleId = o.id;
      txs.push(`Price feed deployed (labelled mock)|${o.hash}`);
      for (const c of PAYOUT_CODES.map((code) => CURRENCIES.find((x) => x.code === code)!)) {
        const p = await soroban.call(admin, oracleId, "set_price", [args.sym(c.code), args.i128(c.mockPrice)]);
        txs.push(`Price set (${c.code})|${p.hash}`);
      }
    }
    const g = await soroban.deploy(
      admin,
      readFileSync(join(wasmDir, "starsends_guarantee.wasm")),
      [
        args.addr(admin.publicKey()),
        args.addr(tokenId),
        args.addr(oracleId),
        args.addr(treasury.publicKey()),
        nativeU32(100), // 1% fee
        nativeU32(200), // quoted rate may be at most 2% off the feed
        args.u64(86_400), // price must be under a day old
      ],
      "guarantee",
    );
    txs.push(`Guarantee contract deployed|${g.hash}`);
    const client = new GuaranteeClient(soroban, g.id, admin.publicKey());
    const ap = await client.addPartner(admin, partner.publicKey(), cfg.PAYOUT_CURRENCY);
    txs.push(`Payout partner added (${cfg.PAYOUT_CURRENCY})|${ap.hash}`);
    saved = { contractId: g.id, oracleId, tokenId, oracleMock, txs, createdAt: Date.now() };
    await store.putMeta("chain", saved);
    console.log(`[setup] guarantee ${g.id} oracle ${oracleId}${oracleMock ? " (mock)" : ""} token ${tokenId}`);
    for (const t of txs) console.log(`[setup] ${t.replace("|", ": ")}`);
  }

  const chain: Chain = {
    soroban,
    horizon,
    admin,
    partner,
    partners,
    partnerFor: (currency: string) => partners[currency] ?? partner,
    treasury,
    usdc,
    tokenId: saved.tokenId,
    oracleId: saved.oracleId,
    guarantee: new GuaranteeClient(soroban, saved.contractId, admin.publicKey()),
  };

  // Register a payout partner for every currency (also upgrades a contract set up for one currency).
  for (const c of PAYOUT_CODES.map((code) => CURRENCIES.find((x) => x.code === code)!)) {
    const kp = partners[c.code];
    const has = await chain.guarantee.partnerCurrency(kp.publicKey()).catch(() => null);
    if (has === c.code) continue;
    const r = await chain.guarantee.addPartner(admin, kp.publicKey(), c.code);
    saved.txs.push(`Payout partner added (${c.code})|${r.hash}`);
    await store.putMeta("chain", saved);
    console.log(`[setup] payout partner for ${c.code}: ${r.hash}`);
  }

  if (saved.oracleMock) {
    // The mock feed's prices go stale after a day, so refresh them every six hours.
    const refresh = async () => {
      for (const c of PAYOUT_CODES.map((code) => CURRENCIES.find((x) => x.code === code)!)) {
        await soroban
          .call(admin, saved!.oracleId, "set_price", [args.sym(c.code), args.i128(c.mockPrice)])
          .then((r) => console.log(`[setup] ${c.code} price refreshed ${r.hash}`))
          .catch((e) => console.error(`[setup] ${c.code} price refresh failed`, e.message));
      }
    };
    await refresh();
    setInterval(refresh, 6 * 3600_000).unref();
  }
  return chain;
}

const nativeU32 = (n: number) => nativeToScVal(n, { type: "u32" });
