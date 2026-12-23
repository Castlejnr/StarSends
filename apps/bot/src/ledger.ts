import { Keypair } from "@stellar/stellar-sdk";
import type { Ledger } from "./bot.js";
import { RATE_SCALE } from "./contract.js";
import type { Chain } from "./setup.js";
import { trustline } from "./setup.js";

/**
 * Stellar testnet. New accounts are funded by friendbot (testnet only); on
 * mainnet StarSends would sponsor the account reserve instead, so users never
 * need to hold XLM.
 */
export class TestnetLedger implements Ledger {
  constructor(private chain: Chain) {}

  async ensureAccount(kp: Keypair): Promise<void> {
    const pub = kp.publicKey();
    try {
      await this.chain.horizon.loadAccount(pub);
    } catch {
      const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(pub)}`);
      if (!res.ok) throw new Error(`friendbot failed: ${res.status}`);
    }
    await trustline(this.chain.horizon, kp, this.chain.usdc);
  }

  async balanceUsd(publicKey: string): Promise<number> {
    try {
      const account = await this.chain.horizon.loadAccount(publicKey);
      const u = this.chain.usdc;
      const line = account.balances.find((b: any) => b.asset_code === u.code && b.asset_issuer === u.issuer) as any;
      return line ? Number(line.balance) : 0;
    } catch {
      return 0;
    }
  }

  /** Reads `oracle_rate(currency)` from the guarantee contract by simulation (no fee, no signature). */
  async quote(currency: string): Promise<number> {
    const raw = await this.chain.guarantee.oracleRate(currency);
    return Number(raw) / Number(RATE_SCALE);
  }
}
