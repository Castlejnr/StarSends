import { byCode, CURRENCIES, currencyFor } from "./currencies.js";
import type { Config } from "./config.js";
import { parse } from "./commands.js";
import { encrypt, normalisePhone, randomCode } from "./crypto.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { keypairFromPhrase, newPhrase } from "./wallet.js";
import type { WhatsApp } from "./whatsapp.js";
import type { Keypair } from "@stellar/stellar-sdk";
import { createHmac } from "node:crypto";
import type { Payments } from "./flows.js";

/** What the bot needs from Stellar. The testnet version lives in ledger.ts. */
export interface Ledger {
  /** Creates the account on chain if needed (fees and reserve paid by StarSends). */
  ensureAccount(kp: Keypair): Promise<void>;
  /** Dollar balance of an account. */
  balanceUsd(publicKey: string): Promise<number>;
  /** Local units per 1 USD, as the guarantee contract will accept it. */
  quote(currency: string): Promise<number>;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const local = (n: number, currency: string) =>
  `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${currency}`;

export class Bot {
  payments: Payments | null = null;
  constructor(
    private cfg: Config,
    private store: Store,
    private wa: WhatsApp,
    private ledger: Ledger,
    private secret: string,
  ) {}

  /** Proves a claim link was handed to the receiver's own WhatsApp. */
  claimKey(code: string, phone: string): string {
    return createHmac("sha256", this.secret).update(`claim:${code}:${phone}`).digest("hex").slice(0, 24);
  }

  /** Every WhatsApp number gets an account the first time it talks to the bot. */
  async userFor(phone: string): Promise<User> {
    const existing = await this.store.getUser(phone);
    if (existing) return existing;
    const phrase = newPhrase();
    const kp = keypairFromPhrase(phrase);
    const user: User = {
      phone,
      publicKey: kp.publicKey(),
      phraseEnc: encrypt(phrase, this.secret),
      selfCustody: false,
      createdAt: Date.now(),
    };
    await this.ledger.ensureAccount(kp);
    await this.store.putUser(user);
    return user;
  }

  async handle(from: string, text: string): Promise<void> {
    const cmd = parse(text);
    const user = await this.userFor(from);
    switch (cmd.kind) {
      case "help":
      case "unknown":
        return this.wa.buttons(
          from,
          `★ Welcome to StarSends. Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.\n\nPays out in ${CURRENCIES.map((c) => c.country).join(", ")}.\n\nTo send, type: send 20 to +2348012345678`,
          [
            { id: "balance", title: "My balance" },
            { id: "history", title: "History" },
            { id: "account", title: "My account" },
          ],
        );
      case "balance": {
        const usd = await this.ledger.balanceUsd(user.publicKey);
        return this.wa.text(from, `Your StarSends balance is ${money(usd)}.`);
      }
      case "account":
        return this.wa.link(
          from,
          "Open your StarSends account on the web to see your details, move your money or take full control of it.",
          "Open my account",
          `${this.cfg.WEB_URL}/account`,
        );
      case "history": {
        const list = (await this.store.transfersFor(from)).slice(0, 5);
        if (!list.length) return this.wa.text(from, "No transfers yet. To send, type: send 20 to +2348012345678");
        const lines = list.map(
          (t) =>
            `${t.fromPhone === from ? "Sent" : "Received"} ${money(t.amountUsd)} · ${t.status.replace("_", " ")} · ${this.cfg.WEB_URL}/r/${t.code}`,
        );
        return this.wa.text(from, lines.join("\n"));
      }
      case "send": {
        const to = normalisePhone(cmd.to);
        if (!to) return this.wa.text(from, "That number doesn't look right. Use the full number with country code, like +2348012345678.");
        if (to === from) return this.wa.text(from, "You can't send to yourself.");
        if (cmd.currency && !byCode(cmd.currency))
          return this.wa.text(from, `StarSends pays out in ${CURRENCIES.map((c) => `${c.country} (${c.code})`).join(", ")}.`);
        const currency = currencyFor(to, cmd.currency, this.cfg.PAYOUT_CURRENCY);
        const rate = await this.ledger.quote(currency).catch(() => null);
        const t: PendingTransfer = {
          code: randomCode(),
          fromPhone: from,
          toPhone: to,
          amountUsd: cmd.amount,
          currency,
          quotedRate: rate,
          contractTransferId: null,
          status: "awaiting_payment",
          txHashes: [],
          createdAt: Date.now(),
        };
        await this.store.putTransfer(t);
        const gets = rate ? ` They get about ${local(cmd.amount * rate * 0.99, t.currency)} after a 1% fee.` : "";
        await this.wa.link(
          from,
          `Send ${money(cmd.amount)} to +${to}.${gets}\n\nYour money is held safely until it's delivered. If it isn't delivered in time, it comes back to you.`,
          `Pay ${money(cmd.amount)}`,
          `${this.cfg.WEB_URL}/pay/${t.code}`,
        );
        const bal = await this.ledger.balanceUsd(user.publicKey).catch(() => 0);
        if (bal + 1e-7 >= cmd.amount) {
          return this.wa.buttons(from, `Or pay from your StarSends balance (${money(bal)}).`, [{ id: `pay ${t.code}`, title: "Pay from balance" }]);
        }
        return;
      }
      case "claim": {
        const t = await this.store.getTransfer(cmd.code);
        if (!t || t.toPhone !== from) return this.wa.text(from, "I couldn't find money waiting for you with that code.");
        if (t.status !== "funded") return this.wa.text(from, `That transfer is ${t.status.replace("_", " ")}.`);
        return this.wa.link(
          from,
          `★ You've got ${money(t.amountUsd)} from +${t.fromPhone}. Choose where it goes: your bank, your mobile money, or keep it here as dollars. Not for you? Type: decline ${t.code}`,
          "Get my money",
          `${this.cfg.WEB_URL}/claim/${t.code}?k=${this.claimKey(t.code, from)}`,
        );
      }
      case "pay": {
        if (!this.payments) return this.wa.text(from, "Payments are starting up. Try again in a minute.");
        try {
          await this.wa.text(from, "Paying from your balance…");
          await this.payments.payFromBalance(cmd.code, from);
        } catch (e: any) {
          return this.wa.text(from, `That didn't go through: ${e?.message ?? "unknown error"}.`);
        }
        return;
      }
      case "decline": {
        if (!this.payments) return this.wa.text(from, "Payments are starting up. Try again in a minute.");
        try {
          await this.payments.decline(cmd.code, from);
          return this.wa.text(from, "Declined. The money went back to the sender.");
        } catch (e: any) {
          return this.wa.text(from, `I couldn't decline that: ${e?.message ?? "unknown error"}.`);
        }
      }
      case "cancel": {
        if (!this.payments) return this.wa.text(from, "Payments are starting up. Try again in a minute.");
        try {
          await this.payments.cancel(cmd.code, from);
          return this.wa.text(from, `Cancelled. If you'd paid, the money is back in your StarSends balance.`);
        } catch (e: any) {
          return this.wa.text(from, `I couldn't cancel that: ${e?.message ?? "unknown error"}.`);
        }
      }
    }
  }

  /** The message the sender forwards to the receiver once they've paid. */
  forwardText(t: PendingTransfer): string {
    const link = `https://wa.me/${this.cfg.BOT_NUMBER}?text=${encodeURIComponent(`claim ${t.code}`)}`;
    return `★ I sent you ${money(t.amountUsd)} with StarSends. Tap to get it: ${link}`;
  }
}
