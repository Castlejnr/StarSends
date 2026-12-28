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
// Button titles: "$20" for whole dollars, "$12.50" otherwise.
const cash = (n: number) => (Number.isInteger(n) ? `$${n}` : money(n));
const MAX_ADD = 1000;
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

  /** A top-up: money the person adds to their own StarSends balance. It is paid on the web page and never locked in the contract. */
  async newTopup(phone: string, amountUsd: number): Promise<PendingTransfer> {
    const user = await this.userFor(phone);
    const t: PendingTransfer = {
      code: randomCode(),
      kind: "topup",
      fromPhone: phone,
      toPhone: phone,
      fromName: user.username ? `@${user.username}` : null,
      amountUsd: Math.round(amountUsd * 100) / 100,
      currency: "USD",
      quotedRate: null,
      contractTransferId: null,
      status: "awaiting_payment",
      txHashes: [],
      createdAt: Date.now(),
    };
    await this.store.putTransfer(t);
    return t;
  }

  /** Proves a claim link was handed to the receiver's own WhatsApp. */
  claimKey(code: string, phone: string): string {
    return createHmac("sha256", this.secret).update(`claim:${code}:${phone}`).digest("hex").slice(0, 24);
  }

  /** How a person shows up in messages: their number, or their WhatsApp username when that's all we have. */
  /** "send" on its own: the people they sent to before, one tap each, or someone new. */
  async askWho(from: string, user: User): Promise<void> {
    const seen = new Set<string>();
    const recent: { id: string; title: string; description?: string }[] = [];
    for (const t of await this.store.transfersFor(from)) {
      if (t.fromPhone !== from || seen.has(t.toPhone)) continue;
      seen.add(t.toPhone);
      const name = user.names?.[t.toPhone] ?? t.toName ?? null;
      const shown = /^\d/.test(t.toPhone) ? `+${t.toPhone}` : t.toPhone;
      recent.push({ id: `pick ${shown} #${t.currency}`, title: name ?? shown, description: name ? shown : undefined });
      if (recent.length === 9) break;
    }
    if (!recent.length) return this.wa.text(from, "Who to? Tap + below, choose Contact and pick them. I'll ask how much.\n\nOr type it in one line, like: send 5 to +2348012345678");
    return this.wa.list(from, "Who to? Pick someone you've sent to, or someone new.", "Choose", [...recent, { id: "someone new", title: "Someone new", description: "Pick from your contacts" }]);
  }

  /** How the sender knows the receiver: the name from the contact they shared, if any. */
  async senderLabel(t: PendingTransfer): Promise<string> {
    return (await this.store.getUser(t.fromPhone))?.names?.[t.toPhone] ?? (await this.nameOf(t.toPhone, t.toName));
  }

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
    let cmd = parse(text);
    if (meta.username || meta.bsuid) await this.seen(from, meta.username, meta.bsuid);
    let user = await this.userFor(from);
    user = { ...user, lastMessageAt: Date.now() };
    await this.store.putUser(user);
    // A bare amount right after picking someone sends to them (the picked person waits 30 minutes).
    if (cmd.kind === "amount") {
      const pick = user.pick && Date.now() - user.pick.at < 30 * 60_000 ? user.pick : null;
      if (!pick) return this.askWho(from, user);
      cmd = { kind: "send", amount: cmd.amount, to: /^\d/.test(pick.to) ? `+${pick.to}` : pick.to, ...(pick.currency ? { currency: pick.currency } : {}) };
    }
    switch (cmd.kind) {
      case "pick": {
        const to = cmd.to.startsWith("@") || cmd.to.startsWith("u:") ? cmd.to : normalisePhone(cmd.to);
        if (!to) return this.wa.text(from, "I couldn't read a WhatsApp number on that contact. Type it instead, like: send 5 to +2348012345678");
        if (to === from) return this.wa.text(from, "That's you. Pick someone else to send to.");
        const names = { ...(user.names ?? {}) };
        if (cmd.name) names[to] = cmd.name;
        user = { ...user, names, pick: { to, at: Date.now(), ...(cmd.currency ? { currency: cmd.currency } : {}) } };
        await this.store.putUser(user);
        const label = names[to] ?? (await this.nameOf(to));
        return this.wa.buttons(from, `How much to ${label}? Tap one, or type any amount, like 15.`, [5, 10, 20].map((n) => ({ id: `${n}`, title: `$${n}` })));
      }
      case "who":
        return this.askWho(from, user);
      case "someone_new":
        return this.wa.text(from, "Tap + below, choose Contact, and pick who to send to. I'll ask how much.\n\nOr type it in one line, like: send 5 to +2348012345678");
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
          `★ Welcome to StarSends. Send money to anyone on WhatsApp. It arrives as promised, or it comes back to you.\n\nPays out in ${CURRENCIES.map((c) => c.country).join(", ")}.\n\nTo send, tap + below, choose Contact and pick someone. Or type: send 20 to Ana, send 20 to +2348012345678, or send 20 to @username\nTo add money to your balance for one-tap sends, type: add 20 (or auto top-up)\nTo get money from any Stellar wallet, type: my address\nOptional: to have money sent to you go to one place on its own, type: my default`,
          [
            { id: "balance", title: "My balance" },
            { id: "history", title: "History" },
            { id: "account", title: "My account" },
          ],
        );
      }
      case "balance": {
        const usd = await this.ledger.balanceUsd(user.publicKey);
        return this.wa.buttons(
          from,
          `★ Your StarSends balance is ${money(usd)}.\n\n${usd > 0 ? "Sends from your balance take one tap, with no card or bank step." : "Add money once, and every send after that takes one tap."}`,
          [
            { id: "add", title: "Add money" },
            { id: "send", title: "Send money" },
            { id: "history", title: "History" },
          ],
        );
      }
      case "add": {
        if (!cmd.amount) {
          return this.wa.buttons(from, "How much do you want to add to your StarSends balance? Tap one, or type any amount, like: add 15", [10, 20, 50].map((n) => ({ id: `add ${n}`, title: `$${n}` })));
        }
        if (cmd.amount < 1 || cmd.amount > MAX_ADD) return this.wa.text(from, `You can add from $1 to ${money(MAX_ADD)} at a time.`);
        const t = await this.newTopup(from, cmd.amount);
        return this.wa.link(
          from,
          `Add ${money(t.amountUsd)} to your StarSends balance. Pay on the StarSends page by bank, app, card or a Stellar wallet, and I'll tell you here when it's in.\n\nYour balance is yours: send from it in one tap, or move it to your bank or any Stellar wallet anytime.`,
          `Add ${cash(t.amountUsd)}`,
          `${this.cfg.WEB_URL}/pay/${t.code}`,
        );
      }
      case "auto": {
        const cur = user.autoTopup ?? null;
        if (cmd.set === "off") {
          await this.store.putUser({ ...user, autoTopup: null });
          return this.wa.text(from, "Auto top-up is off. Your balance only changes when you add money or get paid.");
        }
        if (cmd.set === "on") {
          const below = cmd.below ?? cur?.below ?? 5;
          const add = cmd.add ?? cur?.add ?? 20;
          if (!(below >= 1 && below <= 500 && add >= 5 && add <= MAX_ADD)) return this.wa.text(from, `Use amounts like: auto 5 20 (when it drops below $5, add $20). You can add up to ${money(MAX_ADD)}.`);
          await this.store.putUser({ ...user, autoTopup: { below, add } });
          return this.wa.buttons(
            from,
            `★ Auto top-up is on. When your balance drops below ${money(below)}, StarSends adds ${money(add)} from your card and tells you here, so your sends never wait.\n\nOn the test network no card is charged: StarSends' test money stands in for it.`,
            [
              { id: "auto off", title: "Turn it off" },
              { id: "account", title: "Change amounts" },
            ],
          );
        }
        return this.wa.buttons(
          from,
          cur
            ? `Auto top-up is on: when your balance drops below ${money(cur.below)}, StarSends adds ${money(cur.add)}. To change it, type: auto 10 50`
            : "Auto top-up keeps your balance ready. When it drops below $5, StarSends adds $20 from your card and tells you here, so a send never waits. You can change the amounts anytime.",
          cur
            ? [
                { id: "auto off", title: "Turn it off" },
                { id: "account", title: "Change amounts" },
              ]
            : [
                { id: "auto on", title: "Turn it on" },
                { id: "account", title: "Choose amounts" },
              ],
        );
      }
      case "other": {
        const t = await this.store.getTransfer(cmd.code);
        if (!t || t.fromPhone !== from || t.status !== "awaiting_payment") return this.wa.text(from, "That send isn't waiting for payment.");
        return this.wa.link(from, `Pay ${money(t.amountUsd)} by bank, app, card or a Stellar wallet on the StarSends page.`, `Pay ${cash(t.amountUsd)}`, `${this.cfg.WEB_URL}/pay/${t.code}`);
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
      case "delete":
        return this.deleteData(from, user, !!cmd.confirm);
      case "history": {
        const list = (await this.store.transfersFor(from)).slice(0, 5);
        if (!list.length) return this.wa.text(from, "No transfers yet. To send, type: send 20 to +2348012345678");
        const lines = list.map(
          (t) =>
            t.kind === "topup"
              ? `Added ${money(t.amountUsd)} to your balance · ${t.status === "added" ? "done" : t.status.replace("_", " ")} · ${this.cfg.WEB_URL}/r/${t.code}`
              : `${t.fromPhone === from ? "Sent" : "Received"} ${money(t.amountUsd)} · ${t.status.replace("_", " ")} · ${this.cfg.WEB_URL}/r/${t.code}`,
        );
        return this.wa.text(from, lines.join("\n"));
      }
      case "send": {
        // By number, or by WhatsApp username. A username StarSends hasn't seen yet still works:
        // the money waits for whoever holds that username when they claim it.
        let to: string | null;
        let toName: string | null = null;
        let pendingName = false;
        if (cmd.to.startsWith("name:")) {
          const want = cmd.to.slice(5);
          const hits = Object.entries(user.names ?? {}).filter(([, n]) => n.toLowerCase() === want || n.toLowerCase().split(" ")[0] === want);
          if (hits.length === 1) cmd = { ...cmd, to: hits[0][0].startsWith("@") || hits[0][0].startsWith("u:") ? hits[0][0] : `+${hits[0][0]}` };
          else if (hits.length > 1) return this.wa.list(from, `You have ${hits.length} people called ${want}. Which one?`, "Choose", hits.map(([id, n]) => ({ id: `pick ${/^\d/.test(id) ? "+" + id : id}`, title: n, description: /^\d/.test(id) ? `+${id}` : undefined })));
          else return this.wa.text(from, `I don't know ${want} yet. Tap + below, choose Contact and pick them, or type their number, like: send ${cmd.amount} to +2348012345678`);
        }
        if (cmd.to.startsWith("u:")) {
          to = cmd.to;
        } else if (cmd.to.startsWith("@")) {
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
        const label = user.names?.[to] ?? (await this.nameOf(to, toName));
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
        if (user.pick) await this.store.putUser({ ...user, pick: null });
        const gets = rate ? ` They get about ${local(cmd.amount * rate * 0.99, t.currency)} after a 1% fee.` : "";
        const newName = (await this.reach(to))
          ? `\n\nI'll tell ${label} on WhatsApp as soon as you pay.`
          : `\n\n${label} hasn't used StarSends yet. After you pay, you can tell them in one tap.${pendingName ? ` Only ${toName} can collect it.` : ""}`;
        const summary = `Send ${money(cmd.amount)} to ${label}.${gets}${newName}\n\nYour money is held safely until it's delivered. If it isn't delivered in time, it comes back to you.`;
        let bal = await this.ledger.balanceUsd(user.publicKey).catch(() => 0);
        // Auto top-up on and the balance is short: top it up first, so the send is still one tap.
        if (bal + 1e-7 < cmd.amount && user.autoTopup && this.payments) {
          if (await this.payments.autoTopup(from, cmd.amount).catch(() => false)) bal = await this.ledger.balanceUsd(user.publicKey).catch(() => bal);
        }
        // Enough in their balance: one tap sends it, with no page to open.
        if (bal + 1e-7 >= cmd.amount) {
          return this.wa.buttons(from, `${summary}\n\nYour balance: ${money(bal)}.`, [
            { id: `pay ${t.code}`, title: `Send ${cash(cmd.amount)} now` },
            { id: `other ${t.code}`, title: "Pay another way" },
          ]);
        }
        return this.wa.link(from, `${summary}\n\nTip: type add 20 to keep dollars in StarSends, and your next sends take one tap.`, `Pay ${cash(cmd.amount)}`, `${this.cfg.WEB_URL}/pay/${t.code}`);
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
        if (user.approveSends) {
          const t = await this.store.getTransfer(cmd.code);
          if (!t || t.fromPhone !== from || t.status !== "awaiting_payment") return this.wa.text(from, "That send isn't waiting for payment.");
          return this.wa.link(
            from,
            `Approve sending ${money(t.amountUsd)} with Face ID or your fingerprint. You turned this on, so money only leaves your balance once your phone approves it.`,
            "Approve",
            `${this.cfg.WEB_URL}/approve/${t.code}`,
          );
        }
        if (!this.payments) return this.wa.text(from, "Payments are starting up. Try again in a minute.");
        try {
          await this.wa.text(from, "Sending from your balance…");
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

  /**
   * "delete my data": removes what StarSends keeps about a person (their account record, WhatsApp
   * username, saved payout place and contact names) and takes their number off past send records.
   * Not while money is moving or still held for them, so nobody loses money by deleting.
   */
  async deleteData(from: string, user: User, confirm: boolean): Promise<void> {
    const mine = await this.store.transfersFor(from);
    const open = mine.filter((t) => t.status === "awaiting_payment" || t.status === "funded" || t.status === "claimed");
    if (open.length) {
      return this.wa.text(from, `You have ${open.length === 1 ? "a send" : `${open.length} sends`} still in progress. I can delete your data once ${open.length === 1 ? "it's" : "they're"} finished, or after you cancel or send ${open.length === 1 ? "it" : "them"} back.`);
    }
    const usd = user.selfCustody ? 0 : await this.ledger.balanceUsd(user.publicKey).catch(() => 0);
    if (usd > 0) {
      return this.wa.link(from, `You still have ${money(usd)} here. Move it to your bank or a Stellar wallet first, then type: delete my data`, "Open my account", `${this.cfg.WEB_URL}/account`);
    }
    if (!confirm) {
      return this.wa.buttons(
        from,
        "This deletes what StarSends keeps about you: your account, your WhatsApp username, your usual payout place and the names you gave contacts. Your number comes off past receipts.\n\nRecords on the Stellar test network are public and can't be deleted, but they don't hold your number or name.",
        [{ id: "delete my data now", title: "Delete my data" }],
      );
    }
    for (const t of mine) {
      const next = { ...t };
      if (t.fromPhone === from) Object.assign(next, { fromPhone: "deleted", fromName: null });
      if (t.toPhone === from) Object.assign(next, { toPhone: "deleted", toName: null });
      if (t.payout && t.toPhone === from) next.payout = { method: t.payout.method };
      await this.store.putTransfer(next);
    }
    for (const u of await this.store.allUsers()) {
      if (u.phone !== from && u.names?.[from]) {
        const names = { ...u.names };
        delete names[from];
        await this.store.putUser({ ...u, names, pick: u.pick?.to === from ? null : u.pick });
      }
    }
    await this.store.deleteUser(from);
    return this.wa.text(from, "Done. Your StarSends data is deleted. If you write again, you start with a new, empty account.");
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
