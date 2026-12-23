import {
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import type { Ledger } from "./bot.js";
import type { Config } from "./config.js";

const RATE_SCALE = 10_000_000;

/**
 * Stellar testnet. New accounts are funded by friendbot (testnet only); on
 * mainnet StarSends would sponsor the account reserve instead, so users never
 * need to hold XLM.
 */
export class TestnetLedger implements Ledger {
  private horizon: Horizon.Server;
  private rpc: rpc.Server;
  private usdc: Asset | null;

  constructor(private cfg: Config) {
    this.horizon = new Horizon.Server(cfg.HORIZON_URL);
    this.rpc = new rpc.Server(cfg.SOROBAN_RPC_URL);
    const issuer = process.env.USDC_ISSUER;
    this.usdc = issuer ? new Asset(process.env.USDC_CODE ?? "USDC", issuer) : null;
  }

  async ensureAccount(kp: Keypair): Promise<void> {
    const pub = kp.publicKey();
    let exists = true;
    try {
      await this.horizon.loadAccount(pub);
    } catch {
      exists = false;
    }
    if (!exists) {
      const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(pub)}`);
      if (!res.ok) throw new Error(`friendbot failed: ${res.status}`);
    }
    if (!this.usdc) return;
    const account = await this.horizon.loadAccount(pub);
    const hasLine = account.balances.some(
      (b: any) => b.asset_code === this.usdc!.code && b.asset_issuer === this.usdc!.issuer,
    );
    if (hasLine) return;
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.changeTrust({ asset: this.usdc }))
      .setTimeout(60)
      .build();
    tx.sign(kp);
    await this.horizon.submitTransaction(tx);
  }

  async balanceUsd(publicKey: string): Promise<number> {
    if (!this.usdc) return 0;
    try {
      const account = await this.horizon.loadAccount(publicKey);
      const line = account.balances.find(
        (b: any) => b.asset_code === this.usdc!.code && b.asset_issuer === this.usdc!.issuer,
      ) as any;
      return line ? Number(line.balance) : 0;
    } catch {
      return 0;
    }
  }

  /** Reads `oracle_rate(currency)` from the guarantee contract by simulation (no fee, no signature). */
  async quote(currency: string): Promise<number> {
    if (!this.cfg.GUARANTEE_CONTRACT_ID) throw new Error("GUARANTEE_CONTRACT_ID not set");
    const reader = Keypair.random();
    const source = await this.rpc.getAccount(process.env.READ_ACCOUNT ?? reader.publicKey()).catch(() => null);
    if (!source) throw new Error("set READ_ACCOUNT to any funded testnet account for read-only calls");
    const op = new Contract(this.cfg.GUARANTEE_CONTRACT_ID).call(
      "oracle_rate",
      nativeToScVal(currency, { type: "symbol" }),
    );
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(op)
      .setTimeout(30)
      .build();
    const sim = await this.rpc.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error("quote simulation failed");
    const raw = scValToNative(sim.result.retval as xdr.ScVal) as bigint;
    return Number(raw) / RATE_SCALE;
  }
}
