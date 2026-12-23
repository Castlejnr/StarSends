import type { Config } from "./config.js";
import { parse } from "./commands.js";
import { encrypt, normalisePhone, randomCode } from "./crypto.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { keypairFromPhrase, newPhrase } from "./wallet.js";
import type { WhatsApp } from "./whatsapp.js";
import type { Keypair } from "@stellar/stellar-sdk";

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
  constructor(
    private cfg: Config,
    private store: Store,
    private wa: WhatsApp,
    private ledger: Ledger,
  ) {}

  /** Every WhatsApp number gets an account the first time it talks to the bot. */
  async userFor(phone: string): Promise<User> {
    const existing = await this.store.getUser(phone);
    if (existing) return existing;
    if (!this.cfg.MASTER_KEY) throw new Error("MASTER_KEY is not set");
    const phrase = newPhrase();
    const kp = keypairFromPhrase(phrase);
    const user: User = {
      phone,
      publicKey: kp.publicKey(),
      phraseEnc: encrypt(phrase, this.cfg.MASTER_KEY),
      selfCustody: false,
      createdAt: Date.now(),
    };
    await this.store.putUser(user);
    await this.ledger.ensureAccount(kp);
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
          "★ Welcome to StarSends. Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.\n\nTo send, type: send 20 to +2348012345678",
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
        const rate = await this.ledger.quote(this.cfg.PAYOUT_CURRENCY).catch(() => null);
        const t: PendingTransfer = {
          code: randomCode(),
          fromPhone: from,
          toPhone: to,
          amountUsd: cmd.amount,
          currency: this.cfg.PAYOUT_CURRENCY,
          quotedRate: rate,
          contractTransferId: null,
          status: "awaiting_payment",
          txHashes: [],
          createdAt: Date.now(),
        };
        await this.store.putTransfer(t);
        const gets = rate ? ` They get about ${local(cmd.amount * rate * 0.99, t.currency)} after a 1% fee.` : "";
        return this.wa.link(
          from,
          `Send ${money(cmd.amount)} to +${to}.${gets}\n\nYour money is held safely until it's delivered. If it isn't delivered in time, it comes back to you.`,
          `Pay ${money(cmd.amount)}`,
          `${this.cfg.WEB_URL}/pay/${t.code}`,
        );
      }
      case "claim": {
        const t = await this.store.getTransfer(cmd.code);
        if (!t || t.toPhone !== from) return this.wa.text(from, "I couldn't find money waiting for you with that code.");
        if (t.status !== "funded") return this.wa.text(from, `That transfer is ${t.status.replace("_", " ")}.`);
        return this.wa.link(
          from,
          `★ You've got ${money(t.amountUsd)} from +${t.fromPhone}. Choose where it goes: your bank, your mobile money, or keep it here as dollars.`,
          "Get my money",
          `${this.cfg.WEB_URL}/claim/${t.code}`,
        );
      }
    }
  }

  /** The message the sender forwards to the receiver once they've paid. */
  forwardText(t: PendingTransfer): string {
    const link = `https://wa.me/${this.cfg.BOT_NUMBER}?text=${encodeURIComponent(`claim ${t.code}`)}`;
    return `★ I sent you ${money(t.amountUsd)} with StarSends. Tap to get it: ${link}`;
  }
}
