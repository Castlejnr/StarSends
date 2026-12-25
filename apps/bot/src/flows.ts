import { BASE_FEE, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash, randomBytes } from "node:crypto";
import { depositStatus, startDeposit } from "./anchor.js";
import type { Bot, Ledger } from "./bot.js";
import type { Config } from "./config.js";
import { RATE_SCALE, STROOPS } from "./contract.js";
import { decrypt, receiverHash } from "./crypto.js";
import type { Chain } from "./setup.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { keypairFromPhrase } from "./wallet.js";
import type { WhatsApp } from "./whatsapp.js";

const TTL_SECS = Number(process.env.TRANSFER_TTL_SECS ?? 3 * 24 * 3600); // money comes back after 3 days if undelivered
const money = (n: number) => `$${n.toFixed(2)}`;
const local = (n: number, c: string) => `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${c}`;
const sha = (s: string) => createHash("sha256").update(s).digest();
const toStroops = (usd: number) => BigInt(Math.round(usd * 100)) * BigInt(STROOPS / 100);

/**
 * The money side of a send:
 * pay (card/bank via the payment partner, or balance) -> lock in the guarantee
 * contract -> receiver claims -> partner accepts, pays out, confirms -> delivered.
 * If nobody delivers before the deadline, anyone can trigger the refund; the
 * server does it itself.
 */
export class Payments {
  private busy = new Set<string>();
  private retried = new Set<string>();
  constructor(
    private cfg: Config,
    private store: Store,
    private wa: WhatsApp,
    private chain: Chain,
    private ledger: Ledger,
    private bot: Bot,
    private master: string,
  ) {}

  private keyOf(u: User): Keypair {
    if (!u.phraseEnc) throw new Error("self-custody");
    return keypairFromPhrase(decrypt(u.phraseEnc, this.master));
  }

  private async save(t: PendingTransfer, label?: string, hash?: string) {
    if (label && hash) t.txHashes.push(`${label}|${hash}`);
    await this.store.putTransfer(t);
  }

  /** Card or bank: opens a deposit at Stellar's test payment partner into the sender's own account. */
  async startCard(code: string): Promise<string> {
    const t = await this.store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment") throw new Error("not payable");
    const u = await this.bot.userFor(t.fromPhone);
    const kp = this.keyOf(u);
    try {
      await this.ledger.ensureAccount(kp);
      const d = await startDeposit(kp, t.amountUsd);
      t.depositId = d.id;
      t.error = null;
      await this.save(t);
      return d.url;
    } catch (e: any) {
      t.error = String(e?.message ?? e).slice(0, 300);
      await this.save(t);
      throw e;
    }
  }

  /** Pays from the dollars the sender already holds in StarSends. */
  async payFromBalance(code: string, phone: string): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.fromPhone !== phone) throw new Error("not yours");
    if (t.status !== "awaiting_payment") throw new Error(`already ${t.status}`);
    const u = await this.bot.userFor(phone);
    const bal = await this.ledger.balanceUsd(u.publicKey);
    if (bal + 1e-7 < t.amountUsd) throw new Error(`balance ${money(bal)} is less than ${money(t.amountUsd)}`);
    await this.lock(t);
  }

  /** Moves the sender's dollars into the guarantee contract. */
  private async lock(t: PendingTransfer): Promise<void> {
    if (this.busy.has(t.code)) return;
    this.busy.add(t.code);
    try {
      const u = await this.bot.userFor(t.fromPhone);
      const kp = this.keyOf(u);
      const rate = await this.chain.guarantee.oracleRate(t.currency);
      const r = await this.chain.guarantee.create({
        funder: kp,
        refundTo: kp.publicKey(),
        partner: this.chain.partnerFor(t.currency).publicKey(),
        amountStroops: toStroops(t.amountUsd),
        currency: t.currency,
        rateScaled: rate,
        receiverHash: receiverHash(t.toPhone, this.chain.guarantee.contractId),
        ttlSecs: TTL_SECS,
      });
      t.contractTransferId = r.id;
      t.quotedRate = Number(rate) / Number(RATE_SCALE);
      t.status = "funded";
      t.deadline = Math.floor(Date.now() / 1000) + TTL_SECS;
      t.error = null;
      await this.save(t, "Money locked in the guarantee contract", r.hash);
      const fee = t.partnerFeeUsd ? ` (the card payment partner kept a ${money(t.partnerFeeUsd)} fee)` : "";
      await this.wa.text(
        t.fromPhone,
        `★ Paid${fee}. Your ${money(t.amountUsd)} is held safely for +${t.toPhone}. Forward the next message to them so they can collect it. If it isn't delivered in 3 days, it comes back to you. To take it back before they collect, type: cancel ${t.code}`,
      );
      await this.wa.text(t.fromPhone, this.bot.forwardText(t));
    } catch (e: any) {
      t.error = String(e?.message ?? e).slice(0, 300);
      await this.save(t);
      console.error(`[pay ${t.code}]`, e);
      throw e;
    } finally {
      this.busy.delete(t.code);
    }
  }

  /** Receiver picks where the money goes. The payout partner accepts, pays, then proves it on chain. */
  async claim(code: string, phone: string, payout: NonNullable<PendingTransfer["payout"]>): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.toPhone !== phone) throw new Error("not yours");
    if (t.status !== "funded" || t.contractTransferId == null) throw new Error(`transfer is ${t.status}`);
    t.status = "claimed";
    t.payout = payout;
    await this.save(t);
    const id = t.contractTransferId;
    try {
      const partner = this.chain.partnerFor(t.currency);
      const a = await this.chain.guarantee.accept(partner, id);
      await this.save(t, "Payout partner accepted", a.hash);
      const paid = t.amountUsd * 0.99;
      let proof: Buffer;
      let done: string;
      if (payout.method === "keep") {
        // Confirm first (the partner receives the dollars), then pass them straight on to the receiver.
        const receiver = await this.bot.userFor(phone);
        if (receiver.phraseEnc) await this.ledger.ensureAccount(this.keyOf(receiver));
        proof = sha(`keep|${t.code}|${receiver.publicKey}`);
        const c = await this.chain.guarantee.confirm(partner, id, proof);
        await this.save(t, "Delivery confirmed, contract paid out", c.hash);
        const h = await this.pay(partner, receiver.publicKey, paid, `StarSends ${t.code}`);
        await this.save(t, "Dollars added to the receiver's StarSends balance", h);
        done = `${money(paid)} is now in your StarSends balance. Type balance to see it.`;
      } else {
        // Testnet: the bank or mobile money payout is simulated. A real partner would pay it and put its own receipt here.
        payout.ref = `SIM-${randomBytes(4).toString("hex").toUpperCase()}`;
        proof = sha(`bank|${t.code}|${payout.ref}`);
        const c = await this.chain.guarantee.confirm(partner, id, proof);
        await this.save(t, "Delivery confirmed, contract paid out", c.hash);
        const amt = t.quotedRate ? local(paid * t.quotedRate, t.currency) : money(paid);
        done = `${amt} is on its way to your ${payout.provider ?? "account"} (test network: payout simulated, reference ${payout.ref}).`;
      }
      t.status = "delivered";
      t.payout = { ...payout, account: payout.account ? `••••${payout.account.slice(-4)}` : undefined };
      await this.save(t);
      await this.wa.text(phone, `★ Done. ${done}\nReceipt: ${this.cfg.WEB_URL}/r/${t.code}`);
      await this.wa.text(t.fromPhone, `★ Delivered. +${t.toPhone} got your ${money(t.amountUsd)}. Receipt: ${this.cfg.WEB_URL}/r/${t.code}`);
    } catch (e: any) {
      t.error = String(e?.message ?? e).slice(0, 300);
      await this.save(t);
      console.error(`[claim ${t.code}]`, e);
      throw e;
    }
  }

  async cancel(code: string, phone: string): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.fromPhone !== phone) throw new Error("not yours");
    if (t.status === "awaiting_payment") {
      t.status = "cancelled";
      await this.save(t);
      return;
    }
    if (t.status !== "funded" || t.contractTransferId == null) throw new Error(`transfer is ${t.status}`);
    const u = await this.bot.userFor(phone);
    const r = await this.chain.guarantee.cancel(this.keyOf(u), t.contractTransferId);
    t.status = "cancelled";
    await this.save(t, "Cancelled, money back to the sender", r.hash);
  }

  /**
   * The receiver says no. The guarantee contract sends the money straight back to the
   * sender's StarSends balance (contract cancel, signed with the sender's key the bot holds).
   */
  async decline(code: string, phone: string): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.toPhone !== phone) throw new Error("not yours");
    if (t.status !== "funded" || t.contractTransferId == null) throw new Error(`transfer is ${t.status}`);
    const u = await this.bot.userFor(t.fromPhone);
    if (!u.phraseEnc) throw new Error("the sender holds their own key, so it goes back to them automatically at the deadline");
    const r = await this.chain.guarantee.cancel(this.keyOf(u), t.contractTransferId);
    t.status = "cancelled";
    t.declined = true;
    await this.save(t, "Declined by the receiver, money back to the sender", r.hash);
    await this.wa.text(t.fromPhone, `★ +${t.toPhone} declined your ${money(t.amountUsd)}. It's back in your StarSends balance. Receipt: ${this.cfg.WEB_URL}/r/${t.code}`);
  }

  private async pay(from: Keypair, to: string, usd: number, memo: string): Promise<string> {
    const acct = await this.chain.horizon.loadAccount(from.publicKey());
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: to, asset: this.chain.usdc, amount: usd.toFixed(7) }))
      .setTimeout(60)
      .build();
    void memo;
    tx.sign(from);
    const r = await this.chain.horizon.submitTransaction(tx);
    return r.hash;
  }

  /** Runs every few seconds: finishes card payments and refunds anything past its deadline. */
  async tick(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    for (const t of await this.store.allTransfers()) {
      try {
        const arrived = t.txHashes.some((h) => h.startsWith("Card or bank payment arrived|"));
        if (t.status === "awaiting_payment" && !t.depositId && arrived && t.error && !this.busy.has(t.code) && !this.retried.has(t.code)) {
          // The card payment landed but locking failed (for example the partner's fee left less than asked): lock what arrived.
          this.retried.add(t.code);
          const u = await this.store.getUser(t.fromPhone);
          const bal = u ? await this.ledger.balanceUsd(u.publicKey) : 0;
          const usable = Math.floor(Math.min(bal, t.amountUsd) * 100) / 100;
          if (usable > 0) {
            if (usable < t.amountUsd) t.partnerFeeUsd = Math.round((t.amountUsd - usable) * 100) / 100;
            t.amountUsd = usable;
            await this.save(t);
            await this.lock(t);
          }
        } else if (t.status === "awaiting_payment" && t.depositId && !this.busy.has(t.code)) {
          const u = await this.store.getUser(t.fromPhone);
          if (!u) continue;
          const s = await depositStatus(this.keyOf(u), t.depositId);
          if (s.status === "completed") {
            if (s.stellar_transaction_id) t.txHashes.push(`Card or bank payment arrived|${s.stellar_transaction_id}`);
            t.depositId = null;
            // The payment partner takes its own fee, so lock what actually arrived (never more than asked).
            const got = Number(s.amount_out ?? t.amountUsd);
            if (got > 0 && got < t.amountUsd) {
              t.partnerFeeUsd = Math.round((t.amountUsd - got) * 100) / 100;
              t.amountUsd = Math.floor(got * 100) / 100;
            }
            await this.save(t);
            await this.lock(t);
          } else if (s.status === "error" || s.status === "expired") {
            t.depositId = null;
            t.error = `payment ${s.status}`;
            await this.save(t);
          }
        } else if ((t.status === "funded" || t.status === "claimed") && t.deadline && now > t.deadline + 5 && t.contractTransferId != null) {
          const r = await this.chain.guarantee.refund(this.chain.admin, t.contractTransferId);
          t.status = "refunded";
          await this.save(t, "Deadline passed, refunded in full", r.hash);
          await this.wa.text(t.fromPhone, `Your ${money(t.amountUsd)} to +${t.toPhone} wasn't collected in time, so it's back in your StarSends balance.`);
        }
      } catch (e: any) {
        console.error(`[tick ${t.code}]`, e?.message ?? e);
      }
    }
  }
}
