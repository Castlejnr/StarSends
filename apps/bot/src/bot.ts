import { byCode, CURRENCIES, currencyFor } from "./currencies.js";
import type { Config } from "./config.js";
import { parse } from "./commands.js";
import { encrypt, normalisePhone, randomCode } from "./crypto.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { keypairFromPhrase, newPhrase } from "./wallet.js";
import { isSimPhone, type WhatsApp } from "./whatsapp.js";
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
// Dollars (Ecuador, El Salvador) keep cents; other money is shown whole.
const local = (n: number, c: string) => (c === "USD" ? `$${n.toFixed(2)}` : `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${c}`);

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

  /** How a person shows up in messages: their number, or their WhatsApp username when that's all we have. */
  async nameOf(id: string, hint?: string | null): Promise<string> {
    if (hint) return hint;
    if (id.startsWith("@")) return id;
    if (/^\d/.test(id)) return `+${id}`;
    const u = await this.store.getUser(id);
    return u?.username ? `@${u.username}` : "a WhatsApp user";
  }

  /** The Stellar address (SEP-2 federation) StarSends answers for, like 2348012345678*starsends.vercel.app. */
  stellarAddresses(u: User): string[] {
    const host = new URL(this.cfg.WEB_URL).host;
    const out: string[] = [];
    if (/^\d/.test(u.phone)) out.push(`${u.phone}*${host}`);
    if (u.username) out.push(`${u.username}*${host}`);
    return out;
  }

  /** Keeps the WhatsApp username Meta sent with a message. A username moves to whoever holds it now. */
  async seen(id: string, username?: string, bsuid?: string): Promise<void> {
    const u = await this.userFor(id);
    if ((username && u.username !== username) || (bsuid && u.bsuid !== bsuid)) {
      if (username) {
        const prev = await this.store.userByUsername(username);
        if (prev && prev.phone !== id) await this.store.putUser({ ...prev, username: undefined });
      }
      await this.store.putUser({ ...u, username: username ?? u.username, bsuid: bsuid ?? u.bsuid });
    }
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

  async handle(from: string, text: string, meta: { username?: string; bsuid?: string } = {}): Promise<void> {
    const cmd = parse(text);
    if (meta.username || meta.bsuid) await this.seen(from, meta.username, meta.bsuid);
    let user = await this.userFor(from);
    user = { ...user, lastMessageAt: Date.now() };
    await this.store.putUser(user);
    switch (cmd.kind) {
      case "help":
      case "unknown": {
        // Money waiting for this number or username shows up first, with no code to type.
        const waiting = await this.waitingFor(user);
        if (waiting.length) {
          for (const t of waiting.slice(0, 3)) await this.sendClaim(t, from);
          return;
        }
        return this.wa.buttons(
          from,
          `★ Welcome to StarSends. Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.\n\nPays out in ${CURRENCIES.map((c) => c.country).join(", ")}.\n\nTo send, type: send 20 to +2348012345678 or send 20 to @username\nTo get money from any Stellar wallet, type: my address\nOptional: to have money sent to you go to one place on its own, type: my default`,
          [
            { id: "balance", title: "My balance" },
            { id: "history", title: "History" },
            { id: "account", title: "My account" },
          ],
        );
      }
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
      case "address": {
        if (!user.shareAddress) {
          // Start watching from now, so only new money from outside gets a message.
          const cursor = await this.payments?.latestCursor(user.publicKey).catch(() => undefined);
          await this.store.putUser({ ...user, shareAddress: true, paymentsCursor: cursor ?? user.paymentsCursor });
        }
        const names = this.stellarAddresses(user);
        return this.wa.text(
          from,
          `★ Your Stellar address is ${names.join(" or ")}\n\nAnyone using LOBSTR, Vesseo, Varial (formerly Freighter), xBull or any Stellar wallet can send you dollars (USDC) there. I'll tell you here when it lands.\n\nYour account number, if a wallet asks for it: ${user.publicKey}`,
        );
      }
      case "default": {
        if (cmd.set) {
          await this.store.putUser({ ...user, defaultPayout: cmd.set === "keep" ? { method: "keep" } : null });
          return this.wa.text(from, cmd.set === "keep" ? "Done. Money sent to you now stays here as dollars, on its own." : "Done. I'll ask you each time where money sent to you goes.");
        }
        const d = user.defaultPayout;
        return this.wa.buttons(
          from,
          d ? `Money sent to you goes to ${this.payoutLabel(d)}, on its own, because you chose that. You can change it anytime on the web or here, or pick Ask me each time.` : "Right now you pick where each payment goes, and money waits for you to choose. If you like, pick a usual place and money will go there on its own. It's optional.",
          [
            { id: "default keep", title: "Keep as dollars" },
            { id: "default ask", title: "Ask me each time" },
            { id: "account", title: "Bank or wallet" },
          ],
        );
      }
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
        // By number, or by WhatsApp username. A username StarSends hasn't seen yet still works:
        // the money waits for whoever holds that username when they claim it.
        let to: string | null;
        let toName: string | null = null;
        let pendingName = false;
        if (cmd.to.startsWith("@")) {
          const name = cmd.to.slice(1);
          const known = await this.store.userByUsername(name);
          toName = `@${name}`;
          to = known ? known.phone : toName;
          pendingName = !known;
        } else {
          to = normalisePhone(cmd.to);
        }
        if (!to) return this.wa.text(from, "That number doesn't look right. Use the full number with country code, like +2348012345678.");
        if (to === from || (user.username && toName === `@${user.username}`)) return this.wa.text(from, "You can't send to yourself.");
        if (cmd.currency && !byCode(cmd.currency))
          return this.wa.text(from, `StarSends pays out in ${CURRENCIES.map((c) => `${c.country} (${c.code})`).join(", ")}. Add the money at the end, like: send 5 to +2348012345678 ngn`);
        const currency = currencyFor(to, cmd.currency, this.cfg.PAYOUT_CURRENCY);
        const rate = await this.ledger.quote(currency).catch(() => null);
        const t: PendingTransfer = {
          code: randomCode(),
          fromPhone: from,
          toPhone: to,
          toName,
          fromName: user.username ? `@${user.username}` : null,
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
        const newName = (await this.reach(to))
          ? `\n\nI'll tell ${await this.nameOf(to, toName)} on WhatsApp as soon as you pay.`
          : `\n\n${await this.nameOf(to, toName)} hasn't used StarSends yet. After you pay, you can tell them in one tap.${pendingName ? ` Only ${toName} can collect it.` : ""}`;
        await this.wa.link(
          from,
          `Send ${money(cmd.amount)} to ${await this.nameOf(to, toName)}.${gets}${newName}\n\nYour money is held safely until it's delivered. If it isn't delivered in time, it comes back to you.`,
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
        // Sent to a username before its owner used StarSends: it's theirs once they write from that username.
        if (t && t.toPhone.startsWith("@") && user.username && t.toPhone === `@${user.username}` && t.fromPhone !== from) {
          t.toPhone = from;
          await this.store.putTransfer(t);
        }
        if (!t || t.toPhone !== from) return this.wa.text(from, "I couldn't find money waiting for you with that code.");
        if (t.status !== "funded") return this.wa.text(from, `That transfer is ${t.status.replace("_", " ")}.`);
        return this.sendClaim(t, from);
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

  /** Plain words for where someone's money goes. */
  payoutLabel(p: NonNullable<User["defaultPayout"]>): string {
    if (p.method === "keep") return "your StarSends balance, as dollars";
    if (p.method === "wallet") return `your Stellar wallet ${p.account ? p.account.slice(0, 4) + "…" + p.account.slice(-4) : ""}`.trim();
    return `${p.provider ?? "your bank"}${p.account ? " ••••" + p.account.slice(-4) : ""}`;
  }

  /** The receiver's own message: who sent it, how much, and the button to their private collect page. */
  async sendClaim(t: PendingTransfer, to: string): Promise<void> {
    return this.wa.link(
      to,
      `★ You've got ${money(t.amountUsd)} from ${await this.nameOf(t.fromPhone, t.fromName)}. Choose where it goes: your bank, your mobile money, your own Stellar wallet, or keep it here as dollars. Not for you? Type: decline ${t.code}`,
      "Get my money",
      `${this.cfg.WEB_URL}/claim/${t.code}?k=${this.claimKey(t.code, to)}`,
    );
  }

  /** Funded money waiting for this person, by number or by a username they now hold. Username sends move to them. */
  async waitingFor(user: User): Promise<PendingTransfer[]> {
    const tag = user.username ? `@${user.username}` : null;
    const out: PendingTransfer[] = [];
    for (const t of await this.store.allTransfers()) {
      if (t.status !== "funded" || t.fromPhone === user.phone) continue;
      if (t.toPhone === user.phone) out.push(t);
      else if (tag && t.toPhone === tag) {
        t.toPhone = user.phone;
        await this.store.putTransfer(t);
        out.push(t);
      }
    }
    return out.sort((a, b) => a.createdAt - b.createdAt);
  }

  /**
   * Can StarSends reach this person on WhatsApp without the sender's help? WhatsApp only lets a business
   * message people who wrote to it: freely for 24 hours, then only with an approved template.
   */
  async reach(id: string): Promise<"chat" | "template" | null> {
    if (id.startsWith("@")) return null;
    const u = await this.store.getUser(id);
    if (!u) return null;
    const last = u.lastMessageAt ?? u.createdAt;
    if (isSimPhone(id) || Date.now() - last < 23.5 * 3600_000) return "chat";
    return this.cfg.WHATSAPP_TEMPLATE_MONEY ? "template" : null;
  }

  /** Tells the receiver about money that has just been locked for them. Returns false when only the sender can. */
  async notifyReceiver(t: PendingTransfer): Promise<boolean> {
    const how = await this.reach(t.toPhone);
    if (how === "chat") {
      await this.sendClaim(t, t.toPhone);
      return true;
    }
    if (how === "template") {
      await this.wa.template(
        t.toPhone,
        this.cfg.WHATSAPP_TEMPLATE_MONEY,
        this.cfg.WHATSAPP_TEMPLATE_LANG,
        [money(t.amountUsd), await this.nameOf(t.fromPhone, t.fromName)],
        `claim/${t.code}?k=${this.claimKey(t.code, t.toPhone)}`,
      );
      return true;
    }
    return false;
  }

  /** What the sender's one tap sends their friend: a note in their own chat, with a link that opens StarSends. */
  tellText(t: PendingTransfer): string {
    const link = `https://wa.me/${this.cfg.BOT_NUMBER}?text=${encodeURIComponent(`claim ${t.code}`)}`;
    return `★ I sent you ${money(t.amountUsd)} with StarSends. Tap to get it: ${link}`;
  }

  /** Opens WhatsApp on the sender's chat with their friend, the note already written. */
  tellLink(t: PendingTransfer): string {
    const to = /^\d+$/.test(t.toPhone) ? t.toPhone : "";
    return `https://wa.me/${to}?text=${encodeURIComponent(this.tellText(t))}`;
  }
}
