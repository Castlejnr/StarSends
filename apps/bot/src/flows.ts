import { Asset, BASE_FEE, Federation, Keypair, Memo, Networks, Operation, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { createHash, randomBytes } from "node:crypto";
import { depositStatus, startDeposit } from "./anchor.js";
import type { Bot, Ledger } from "./bot.js";
import { siteHosts, type Config } from "./config.js";
import { RATE_SCALE, STROOPS } from "./contract.js";
import { decrypt, receiverHash } from "./crypto.js";
import type { Chain } from "./setup.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { serial } from "./serial.js";
import { keypairFromPhrase } from "./wallet.js";

/** On card sends below this, StarSends pays the card partner's fee. */
export const FEE_COVER_UNDER_USD = 20;
import type { WhatsApp } from "./whatsapp.js";

const TTL_SECS = Number(process.env.TRANSFER_TTL_SECS ?? 3 * 24 * 3600); // money comes back after 3 days if undelivered
const money = (n: number) => `$${n.toFixed(2)}`;
const local = (n: number, c: string) => (c === "USD" ? `$${n.toFixed(2)}` : `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${c}`);
const sha = (s: string) => createHash("sha256").update(s).digest();
const toStroops = (usd: number) => BigInt(Math.round(usd * 100)) * BigInt(STROOPS / 100);
const short = (g: string) => `${g.slice(0, 4)}…${g.slice(-4)}`;
/** A memo as wallets and exchanges give it: digits are an id memo, anything else text (up to 28 bytes). */
function memoOf(m?: string | null): Memo {
  const v = (m ?? "").trim();
  if (!v) return Memo.none();
  if (/^\d{1,20}$/.test(v) && BigInt(v) < 2n ** 64n) return Memo.id(v);
  if (Buffer.byteLength(v) > 28) throw new Error("That memo is too long. Wallets and exchanges use 28 characters at most.");
  return Memo.text(v);
}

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
  private linkCheck = new Map<string, number>();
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
      // Test network: the test partner's form only needs test details, so StarSends fills them in.
      const name = (t.fromName ?? "").trim().split(/\s+/).filter(Boolean);
      const d = await startDeposit(kp, t.amountUsd, { first: name[0] ?? "StarSends", last: name.slice(1).join(" ") || "Sender", email: `test+${t.code.toLowerCase()}@example.com` });
      t.depositId = d.id;
      t.depositAt = Date.now();
      t.error = null;
      await this.save(t);
      return d.url;
    } catch (e: any) {
      t.error = String(e?.message ?? e).slice(0, 300);
      await this.save(t);
      throw e;
    }
  }

  /**
   * Auto top-up: when someone turned it on and their balance is below their mark (or short of a send),
   * StarSends adds their chosen amount from their saved card. On the test network no card can be saved,
   * so StarSends' test money stands in for the card charge, and the receipt says so.
   */
  async autoTopup(phone: string, need = 0): Promise<boolean> {
    const key = `auto:${phone}`;
    if (this.busy.has(key)) return false;
    this.busy.add(key);
    try {
      const u = await this.bot.userFor(phone);
      const a = u.autoTopup;
      if (!a || !u.phraseEnc) return false;
      await this.ledger.ensureAccount(this.keyOf(u));
      const bal = await this.ledger.balanceUsd(u.publicKey);
      if (bal + 1e-7 >= Math.max(a.below, need)) return false;
      const add = Math.min(1000, Math.max(a.add, Math.ceil(need - bal)));
      const t = await this.bot.newTopup(phone, add);
      t.auto = true;
      await this.save(t);
      return await this.backupPay(t, u, "Auto top-up from the saved card (card charge simulated on the test network)");
    } catch (e: any) {
      console.error(`[auto ${phone}]`, e?.message ?? e);
      return false;
    } finally {
      this.busy.delete(key);
    }
  }

  /** Pays from the dollars the sender already holds in StarSends. */
  async payFromBalance(code: string, phone: string, approved = false): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.fromPhone !== phone) throw new Error("not yours");
    if (t.status !== "awaiting_payment") throw new Error(`already ${t.status}`);
    if (t.kind === "topup") throw new Error("money you add is paid on the StarSends page");
    const u = await this.bot.userFor(phone);
    if (u.approveSends && !approved) throw new Error("approve this send with your fingerprint or face first");
    let bal = await this.ledger.balanceUsd(u.publicKey);
    if (bal + 1e-7 < t.amountUsd && u.autoTopup && (await this.autoTopup(phone, t.amountUsd))) bal = await this.ledger.balanceUsd(u.publicKey);
    if (bal + 1e-7 < t.amountUsd) throw new Error(`balance ${money(bal)} is less than ${money(t.amountUsd)}`);
    await this.lock(t);
    // The send took the balance low: top it back up for next time.
    if (u.autoTopup) this.autoTopup(phone).catch(() => undefined);
  }

  /** A top-up has landed in the person's own Stellar account: it stays there as their balance. */
  private async finishTopup(t: PendingTransfer): Promise<void> {
    t.status = "added";
    t.error = null;
    await this.save(t);
    const u = await this.bot.userFor(t.fromPhone);
    const bal = await this.ledger.balanceUsd(u.publicKey).catch(() => null);
    const fee = t.partnerFeeUsd ? ` The card payment partner kept a ${money(t.partnerFeeUsd)} fee.` : "";
    if (t.auto) {
      await this.wa.text(
        t.fromPhone,
        `★ Auto top-up: ${money(t.amountUsd)} added to your StarSends balance from your card${bal != null ? `. Your balance is ${money(bal)}` : ""}. On the test network StarSends' test money stood in for the card. To change or turn it off, type: auto top-up`,
      );
      return;
    }
    await this.wa.buttons(
      t.fromPhone,
      `★ ${money(t.amountUsd)} added to your StarSends balance.${fee}${bal != null ? ` Your balance is ${money(bal)}.` : ""}\n\nSends from your balance now take one tap.`,
      [
        { id: "send", title: "Send money" },
        { id: "balance", title: "My balance" },
      ],
    );
  }

  /** Moves the sender's dollars into the guarantee contract. */
  private async lock(t: PendingTransfer): Promise<void> {
    if (this.busy.has(t.code)) return;
    if (t.kind === "topup") {
      this.busy.add(t.code);
      try {
        const now = await this.store.getTransfer(t.code);
        if (now?.status !== "added") await this.finishTopup(t);
      } finally {
        this.busy.delete(t.code);
      }
      return;
    }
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
      const fee = t.feeCoveredUsd ? `. No card fee: StarSends paid it for you` : t.partnerFeeUsd ? ` (the card payment partner kept a ${money(t.partnerFeeUsd)} fee)` : "";
      const name = await this.bot.senderLabel(t);
      // The receiver picked a usual place: it goes there on its own, and both sides are told.
      const usual = (await this.store.getUser(t.toPhone))?.defaultPayout;
      if (usual) {
        t.autoPayout = true;
        await this.save(t);
        await this.wa.text(t.fromPhone, `★ Paid${fee}. Your ${money(t.amountUsd)} is on its way to ${name}, straight to the place they picked. If it isn't delivered in 3 days, it comes back to you.`);
        await this.wa.text(t.toPhone, `★ ${await this.bot.nameOf(t.fromPhone, t.fromName)} sent you ${money(t.amountUsd)}. It's going to ${this.bot.payoutLabel(usual)}, as you set. To change where money goes, type: my default`);
        this.claim(t.code, t.toPhone, { ...usual, ref: undefined }).catch((e) => console.error(`[auto ${t.code}]`, e));
        return;
      }
      const told = await this.bot.notifyReceiver(t).catch((e) => {
        console.error(`[notify ${t.code}]`, e);
        return false;
      });
      const after = `If it isn't delivered in 3 days, it comes back to you. To take it back before they collect, type: cancel ${t.code}`;
      if (told) {
        await this.wa.text(t.fromPhone, `★ Paid${fee}. Your ${money(t.amountUsd)} is held safely for ${name}, and I've told them on WhatsApp. ${after}`);
      } else {
        await this.wa.link(
          t.fromPhone,
          `★ Paid${fee}. Your ${money(t.amountUsd)} is held safely for ${name}. They haven't used StarSends yet, so let them know in one tap. ${after}`,
          "Tell on WhatsApp",
          this.bot.tellLink(t),
        );
      }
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
  async claim(code: string, phone: string, payout: NonNullable<PendingTransfer["payout"]>, remember = false): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.toPhone !== phone) throw new Error("not yours");
    if (remember) {
      const u = await this.bot.userFor(phone);
      await this.store.putUser({ ...u, defaultPayout: { method: payout.method, account: payout.account, provider: payout.provider, name: payout.name, memo: payout.memo } });
    }
    if (t.status !== "funded" || t.contractTransferId == null) throw new Error(`transfer is ${t.status}`);
    if (this.busy.has(code)) throw new Error("already collecting");
    t.status = "claimed";
    t.payout = payout;
    if (payout.method !== "keep" && payout.method !== "wallet") {
      // Testnet: the bank or mobile money payout is simulated. A real partner would pay it and put its own receipt here.
      payout.ref = `SIM-${randomBytes(4).toString("hex").toUpperCase()}`;
    }
    t.error = undefined;
    await this.save(t);
    await this.deliver(t);
  }

  /**
   * Accept, confirm and pay out, picking up where an earlier try stopped: each step that already
   * has its transaction on the receipt is skipped, and the contract's own state is checked before
   * accepting or confirming again. A failed try is picked up again by tick().
   */
  private async deliver(t: PendingTransfer): Promise<void> {
    const payout = t.payout!;
    const phone = t.toPhone;
    const id = t.contractTransferId!;
    const did = (label: string) => t.txHashes.some((h) => h.startsWith(`${label}|`));
    const onChain = async (): Promise<string> => JSON.stringify((await this.chain.guarantee.get(id).catch(() => null))?.status ?? "");
    this.busy.add(t.code);
    try {
      const partner = this.chain.partnerFor(t.currency);
      if (!did("Payout partner accepted")) {
        const st = await onChain();
        if (st.includes("Funded") || st === "") {
          const a = await this.chain.guarantee.accept(partner, id);
          await this.save(t, "Payout partner accepted", a.hash);
        }
      }
      const paid = t.amountUsd * 0.99;
      const confirm = async (proof: Buffer) => {
        if (did("Delivery confirmed, contract paid out")) return;
        if ((await onChain()).includes("Delivered")) return;
        const c = await this.chain.guarantee.confirm(partner, id, proof);
        await this.save(t, "Delivery confirmed, contract paid out", c.hash);
      };
      let done: string;
      if (payout.method === "keep") {
        // Confirm first (the partner receives the dollars), then pass them straight on to the receiver.
        const receiver = await this.bot.userFor(phone);
        if (receiver.phraseEnc) await this.ledger.ensureAccount(this.keyOf(receiver));
        await confirm(sha(`keep|${t.code}|${receiver.publicKey}`));
        const label = "Dollars added to the receiver's StarSends balance";
        if (!did(label)) await this.save(t, label, await this.pay(partner, receiver.publicKey, paid, `StarSends ${t.code}`));
        done = `${money(paid)} is now in your StarSends balance. Type balance to see it.`;
      } else if (payout.method === "wallet" && payout.account) {
        // Straight to the receiver's own Stellar wallet (LOBSTR, Vesseo, Beans, Freighter, an exchange...).
        await confirm(sha(`wallet|${t.code}|${payout.account}|${payout.memo ?? ""}`));
        const label = "Dollars sent to the receiver's own Stellar wallet";
        if (!did(label)) {
          const h = await this.pay(partner, payout.account, paid, payout.memo);
          payout.ref = h;
          await this.save(t, label, h);
        }
        done = `${money(paid)} (USDC) is in your Stellar wallet ${short(payout.account)}.`;
      } else {
        if (!payout.ref) payout.ref = `SIM-${randomBytes(4).toString("hex").toUpperCase()}`;
        await confirm(sha(`bank|${t.code}|${payout.ref}`));
        const amt = t.quotedRate ? local(paid * t.quotedRate, t.currency) : money(paid);
        done = `${amt} is on its way to your ${payout.provider ?? "account"} (test network: payout simulated, reference ${payout.ref}).`;
      }
      t.status = "delivered";
      t.error = undefined;
      t.payout = { ...payout, account: payout.account ? (payout.method === "wallet" ? short(payout.account) : `••••${payout.account.slice(-4)}`) : undefined };
      await this.save(t);
      await this.wa.text(phone, `★ Done. ${done}\nReceipt: ${this.cfg.WEB_URL}/r/${t.code}`);
      await this.wa.text(t.fromPhone, `★ Delivered. ${await this.bot.senderLabel(t)} got your ${money(t.amountUsd)}. Receipt: ${this.cfg.WEB_URL}/r/${t.code}`);
    } catch (e: any) {
      t.error = String(e?.message ?? e).slice(0, 300);
      t.deliverTries = (t.deliverTries ?? 0) + 1;
      await this.save(t);
      console.error(`[deliver ${t.code}]`, e);
      throw e;
    } finally {
      this.busy.delete(t.code);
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
    await this.wa.text(t.fromPhone, `★ ${await this.bot.senderLabel(t)} declined your ${money(t.amountUsd)}. It's back in your StarSends balance. Receipt: ${this.cfg.WEB_URL}/r/${t.code}`);
  }

  /**
   * Card sends under FEE_COVER_UNDER_USD: StarSends pays the card partner's fee from its treasury
   * (where the 1% StarSends fee collects), so the sender's full amount is sent. If the treasury
   * can't cover it, the send goes ahead with what arrived, as before.
   */
  private async coverFee(t: PendingTransfer, u: User): Promise<boolean> {
    const fee = t.partnerFeeUsd ?? 0;
    if (fee <= 0 || t.amountUsd >= FEE_COVER_UNDER_USD || t.feeCoveredUsd || t.kind === "topup") return false;
    try {
      const acct = await this.chain.horizon.loadAccount(this.chain.treasury.publicKey());
      const held = this.usdcHeld(acct) ?? 0;
      if (held < fee) return false;
      const h = await this.pay(this.chain.treasury, u.publicKey, fee, `StarSends ${t.code}`);
      t.feeCoveredUsd = fee;
      t.txHashes.push(`StarSends paid the card partner's fee|${h}`);
      return true;
    } catch (e: any) {
      console.error(`[cover ${t.code}]`, e?.message ?? e);
      return false;
    }
  }

  private pay(from: Keypair, to: string, usd: number, memo?: string | null): Promise<string> {
    // Same queue as the contract calls: a partner's payout never races its own accept or confirm.
    return serial(from.publicKey(), () => this.payNow(from, to, usd, memo));
  }

  private async payNow(from: Keypair, to: string, usd: number, memo?: string | null): Promise<string> {
    const acct = await this.chain.horizon.loadAccount(from.publicKey());
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET, memo: memoOf(memo) })
      .addOperation(Operation.payment({ destination: to, asset: this.chain.usdc, amount: usd.toFixed(7) }))
      .setTimeout(60)
      .build();
    tx.sign(from);
    const r = await this.chain.horizon.submitTransaction(tx);
    return r.hash;
  }

  // ---- Working with other Stellar wallets ----

  private usdcHeld(acct: { balances: any[] }): number | null {
    const b = acct.balances.find((x: any) => x.asset_code === this.chain.usdc.getCode() && x.asset_issuer === this.chain.usdc.getIssuer());
    return b ? Number(b.balance) : null;
  }

  /**
   * Checks a Stellar address a receiver typed (G... or a federation name like
   * name*lobstr.co) before the guarantee contract pays out to it.
   */
  async resolveWallet(input: string, memo?: string | null): Promise<{ address: string; memo: string | null }> {
    const v = input.trim();
    let address = v;
    let m = memo?.trim() || null;
    if (v.includes("*")) {
      const [name, domain] = [v.slice(0, v.lastIndexOf("*")), v.slice(v.lastIndexOf("*") + 1).toLowerCase()];
      if (siteHosts(this.cfg).includes(domain)) {
        const u = await this.lookupName(name);
        if (!u) throw new Error("No StarSends user has that Stellar address turned on.");
        address = u.publicKey;
      } else {
        const r = await Federation.Server.resolve(v).catch(() => null);
        if (!r?.account_id) throw new Error("That Stellar address didn't resolve. Check the spelling, or paste the account number (starts with G).");
        address = r.account_id;
        if (r.memo && !m) m = String(r.memo);
      }
    }
    if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("That doesn't look like a Stellar address. It starts with G and has 56 characters.");
    memoOf(m); // throws on a bad memo
    const acct = await this.chain.horizon.loadAccount(address).catch(() => null);
    if (!acct) throw new Error("That Stellar account isn't open on the test network yet. Fund it first, then try again.");
    if (this.usdcHeld(acct) == null) throw new Error("That wallet hasn't added USDC yet. In your wallet, add the USDC asset, then try again.");
    return { address, memo: m };
  }

  /** SEP-2 federation names StarSends answers for: phone digits or a WhatsApp username. Only for users who turned it on. */
  async lookupName(name: string): Promise<User | null> {
    const n = name.trim().replace(/^\+/, "");
    const u = /^\d{8,15}$/.test(n) ? await this.store.getUser(n) : await this.store.userByUsername(n);
    return u?.shareAddress ? u : null;
  }

  /** Paying from someone's own Stellar wallet: StarSends builds the payment, the wallet signs it. */
  async walletPayBuild(code: string, account: string): Promise<{ xdr: string; networkPassphrase: string }> {
    const t = await this.store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment") throw new Error("This send isn't waiting for payment.");
    if (!StrKey.isValidEd25519PublicKey(account)) throw new Error("The wallet gave an address StarSends can't use.");
    const u = await this.bot.userFor(t.fromPhone);
    if (u.phraseEnc) await this.ledger.ensureAccount(this.keyOf(u));
    const src = await this.chain.horizon.loadAccount(account).catch(() => null);
    if (!src) throw new Error("That wallet's account isn't open on the Stellar test network yet.");
    const held = this.usdcHeld(src);
    if (held == null) throw new Error("That wallet hasn't added USDC yet.");
    if (held + 1e-7 < t.amountUsd) throw new Error(`That wallet holds ${money(held)} in USDC, less than ${money(t.amountUsd)}.`);
    const tx = new TransactionBuilder(src, { fee: String(Number(BASE_FEE) * 10), networkPassphrase: Networks.TESTNET, memo: Memo.text(`StarSends ${t.code}`) })
      .addOperation(Operation.payment({ destination: u.publicKey, asset: this.chain.usdc, amount: t.amountUsd.toFixed(7) }))
      .setTimeout(600)
      .build();
    return { xdr: tx.toXDR(), networkPassphrase: Networks.TESTNET };
  }

  /** Takes the signed payment back, checks it is exactly the one we built, sends it, then locks the money. */
  async walletPaySubmit(code: string, xdr: string): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment") throw new Error("This send isn't waiting for payment.");
    if (this.busy.has(code) || t.paidFrom) throw new Error("This send is already being paid.");
    const u = await this.bot.userFor(t.fromPhone);
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    if (!(tx instanceof Transaction) || tx.operations.length !== 1) throw new Error("That isn't the payment StarSends asked for.");
    const op: any = tx.operations[0];
    const memoText = tx.memo.type === "text" && tx.memo.value != null ? (typeof tx.memo.value === "string" ? tx.memo.value : Buffer.from(tx.memo.value as Uint8Array).toString("utf8")) : "";
    const memoOk = memoText === `StarSends ${t.code}`;
    if (op.type !== "payment" || op.destination !== u.publicKey || !op.asset.equals(this.chain.usdc) || op.amount !== t.amountUsd.toFixed(7) || !memoOk || !tx.signatures.length)
      throw new Error("That isn't the payment StarSends asked for.");
    this.busy.add(code);
    try {
      const r = await this.chain.horizon.submitTransaction(tx);
      t.paidFrom = tx.source;
      await this.save(t, "Paid from a Stellar wallet", r.hash);
    } catch (e: any) {
      const codes = e?.response?.data?.extras?.result_codes;
      throw new Error(codes ? `Stellar refused the payment (${JSON.stringify(codes)}).` : String(e?.message ?? e));
    } finally {
      this.busy.delete(code);
    }
    await this.lock(t);
  }

  /** Stellar's standard pay link (SEP-7) for this send: any wallet opens with the amount, the account and the memo filled in. */
  async walletPayLink(code: string): Promise<{ uri: string; destination: string; memo: string }> {
    const t = await this.store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment") throw new Error("This send isn't waiting for payment.");
    const u = await this.bot.userFor(t.fromPhone);
    if (u.phraseEnc) await this.ledger.ensureAccount(this.keyOf(u));
    const memo = `StarSends ${t.code}`;
    const q = new URLSearchParams({
      destination: u.publicKey,
      amount: t.amountUsd.toFixed(2),
      asset_code: this.chain.usdc.getCode(),
      asset_issuer: this.chain.usdc.getIssuer() ?? "",
      memo,
      memo_type: "MEMO_TEXT",
      msg: t.kind === "topup" ? `StarSends: add ${money(t.amountUsd)} to your StarSends balance` : `StarSends: ${money(t.amountUsd)} send, held in a Stellar contract until it's collected`,
      network_passphrase: String(Networks.TESTNET),
    });
    t.linkSince = t.linkSince ?? Date.now();
    await this.save(t);
    return { uri: `web+stellar:pay?${q.toString().replace(/\+/g, "%20")}`, destination: u.publicKey, memo };
  }

  /** Looks for a wallet payment made from the pay link: USDC to the sender's account with this send's memo. */
  private async findLinkPayment(t: PendingTransfer, u: User): Promise<{ hash: string; from: string } | null> {
    const r: any = await this.chain.horizon.payments().forAccount(u.publicKey).order("desc").limit(20).join("transactions").call();
    for (const p of r.records as any[]) {
      const tx = p.transaction_attr ?? (typeof p.transaction === "function" ? null : p.transaction);
      const memo = tx?.memo ?? "";
      const isUsdc = p.asset_code === this.chain.usdc.getCode() && p.asset_issuer === this.chain.usdc.getIssuer();
      if (p.type === "payment" && p.to === u.publicKey && isUsdc && memo === `StarSends ${t.code}` && Number(p.amount) + 1e-7 >= t.amountUsd) return { hash: p.transaction_hash, from: p.from };
    }
    return null;
  }

  /** Keeps StarSends' test money topped up by buying test USDC with test XLM on Stellar's test exchange. */
  async stockTreasury(need = 0): Promise<number> {
    const acct = await this.chain.horizon.loadAccount(this.chain.treasury.publicKey());
    const held = this.usdcHeld(acct) ?? 0;
    if (held >= need + 20) return held;
    const buy = Math.max(100, Math.ceil(need + 50 - held));
    await serial(this.chain.treasury.publicKey(), async () => {
      const a = await this.chain.horizon.loadAccount(this.chain.treasury.publicKey());
      const tx = new TransactionBuilder(a, { fee: String(Number(BASE_FEE) * 10), networkPassphrase: Networks.TESTNET })
        .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "2000", destination: this.chain.treasury.publicKey(), destAsset: this.chain.usdc, destAmount: buy.toFixed(7), path: [] }))
        .setTimeout(60)
        .build();
      tx.sign(this.chain.treasury);
      await this.chain.horizon.submitTransaction(tx);
    });
    console.log(`[treasury] bought ${buy} test USDC`);
    return held + buy;
  }

  /** When Stellar's test card partner fails, StarSends' own test money pays the send, so it never gets stuck. */
  private async backupPay(t: PendingTransfer, u: User, label = "Test card payment, paid by StarSends because the test card partner failed"): Promise<boolean> {
    try {
      const held = await this.stockTreasury(t.amountUsd);
      if (held + 1e-7 < t.amountUsd) return false;
      const h = await this.pay(this.chain.treasury, u.publicKey, t.amountUsd, `StarSends ${t.code}`);
      t.depositId = null;
      t.error = null;
      t.backupPaid = true;
      t.txHashes.push(`${label}|${h}`);
      await this.save(t);
      await this.lock(t);
      return true;
    } catch (e: any) {
      console.error(`[backup ${t.code}]`, e?.message ?? e);
      return false;
    }
  }

  /**
   * Local bank, app or USSD payment (OPay, Pix, SPEI and others). On the test network no partner moves
   * real local money, so once the sender says they've paid, StarSends' test money stands in for the
   * bank's side and the send carries on exactly as a real deposit would.
   */
  async localPay(code: string, method: string, country: string): Promise<void> {
    const t = await this.store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment") throw new Error("This send isn't waiting for payment.");
    if (this.busy.has(code) || t.depositId || t.paidFrom) throw new Error("This send is already being paid.");
    const u = await this.bot.userFor(t.fromPhone);
    if (u.phraseEnc) await this.ledger.ensureAccount(this.keyOf(u));
    const label = `Paid by ${method.slice(0, 40)} in ${country.slice(0, 30)} (bank side simulated on the test network)`;
    if (!(await this.backupPay(t, u, label))) throw new Error("StarSends couldn't take the payment just now. Try again in a minute.");
  }

  /** Where to start watching an account for money from outside. */
  async latestCursor(publicKey: string): Promise<string | undefined> {
    const r = await this.chain.horizon.payments().forAccount(publicKey).order("desc").limit(1).call();
    return r.records[0]?.paging_token;
  }

  private watchAt = 0;
  /** Tells people on WhatsApp when dollars arrive from any Stellar wallet at their Stellar address. */
  async watchIncoming(): Promise<void> {
    if (Date.now() - this.watchAt < 30_000) return;
    this.watchAt = Date.now();
    const ours = new Set([this.chain.admin.publicKey(), this.chain.treasury.publicKey(), ...Object.values(this.chain.partners).map((k) => k.publicKey())]);
    const all = await this.store.allTransfers();
    const known = new Set(all.flatMap((t) => t.txHashes.map((h) => h.split("|")[1])));
    // A card payment in flight lands from the payment partner; the card flow reports that one itself.
    const depositing = new Set(all.filter((t) => t.status === "awaiting_payment" && (t.depositId || t.linkSince)).map((t) => t.fromPhone));
    for (const u of await this.store.allUsers()) {
      if (!u.shareAddress || depositing.has(u.phone)) continue;
      try {
        const r = await this.chain.horizon.payments().forAccount(u.publicKey).cursor(u.paymentsCursor ?? "0").order("asc").limit(20).call();
        if (!r.records.length) continue;
        for (const p of r.records as any[]) {
          const isUsdc = p.asset_code === this.chain.usdc.getCode() && p.asset_issuer === this.chain.usdc.getIssuer();
          if (!["payment", "path_payment_strict_receive", "path_payment_strict_send"].includes(p.type) || p.to !== u.publicKey || !isUsdc) continue;
          if (ours.has(p.from) || known.has(p.transaction_hash)) continue;
          const bal = await this.ledger.balanceUsd(u.publicKey).catch(() => null);
          await this.wa.text(u.phone, `★ You got ${money(Number(p.amount))} from a Stellar wallet (${short(p.from)}).${bal != null ? ` Your StarSends balance is ${money(bal)}.` : ""}`);
        }
        await this.store.putUser({ ...u, paymentsCursor: r.records[r.records.length - 1].paging_token });
      } catch (e: any) {
        console.error(`[watch ${u.publicKey}]`, e?.message ?? e);
      }
    }
  }

  /** Runs every few seconds: finishes card payments and refunds anything past its deadline. */
  async tick(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    await this.watchIncoming().catch((e) => console.error("[watch]", e?.message ?? e));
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
            if (usable < t.amountUsd) {
              t.partnerFeeUsd = Math.round((t.amountUsd - usable) * 100) / 100;
              if (u && t.feeCoveredUsd == null && (await this.coverFee(t, u))) { await this.save(t); await this.lock(t); continue; }
            }
            if (t.feeCoveredUsd == null) t.amountUsd = usable;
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
              // On small sends StarSends pays the card partner's fee, so the full amount is sent.
              if (!(await this.coverFee(t, u))) t.amountUsd = Math.floor(got * 100) / 100;
            }
            await this.save(t);
            await this.lock(t);
          } else if (s.status === "error" || s.status === "expired" || (s.status === "pending_anchor" && t.depositAt && Date.now() - t.depositAt > 3 * 60_000)) {
            // The test card partner failed or got stuck after taking the payment: StarSends' own test money steps in.
            if (!(await this.backupPay(t, u))) {
              t.depositId = null;
              t.error = `payment ${s.status}`;
              await this.save(t);
            }
          }
        } else if (t.status === "awaiting_payment" && !t.depositId && t.linkSince && !t.paidFrom && !this.busy.has(t.code) && Date.now() - t.linkSince < 30 * 60_000 && Date.now() - (this.linkCheck.get(t.code) ?? 0) > 8000) {
          // Paid from a wallet through the pay link: lock it as soon as it shows on Stellar.
          this.linkCheck.set(t.code, Date.now());
          const u = await this.store.getUser(t.fromPhone);
          const found = u ? await this.findLinkPayment(t, u) : null;
          if (found) {
            t.paidFrom = found.from;
            await this.save(t, "Paid from a Stellar wallet", found.hash);
            await this.lock(t);
          }
        } else if (t.status === "claimed" && t.error && t.payout && t.contractTransferId != null && !this.busy.has(t.code) && (t.deliverTries ?? 0) < 5 && !(t.deadline && now > t.deadline - 60)) {
          // A payout that stopped part way (for example the network was busy): finish it.
          await this.deliver(t);
        } else if ((t.status === "funded" || t.status === "claimed") && t.deadline && now > t.deadline + 5 && t.contractTransferId != null) {
          const r = await this.chain.guarantee.refund(this.chain.admin, t.contractTransferId);
          t.status = "refunded";
          await this.save(t, "Deadline passed, refunded in full", r.hash);
          await this.wa.text(t.fromPhone, `Your ${money(t.amountUsd)} to ${await this.bot.senderLabel(t)} wasn't collected in time, so it's back in your StarSends balance.`);
        }
      } catch (e: any) {
        console.error(`[tick ${t.code}]`, e?.message ?? e);
      }
    }
  }
}
