import { createHash } from "node:crypto";
import { byCode, CURRENCIES } from "./currencies.js";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Hono } from "hono";
import type { Bot, Ledger } from "./bot.js";
import { siteHosts, type Config } from "./config.js";
import { checkName } from "./namecheck.js";
import { decrypt, normalisePhone } from "./crypto.js";
import type { PendingTransfer, Store, User } from "./store.js";
import { keypairFromPhrase } from "./wallet.js";
import type { WhatsApp } from "./whatsapp.js";
import { cleanUsername, isSimPhone } from "./whatsapp.js";
import type { Payments } from "./flows.js";
import { Passkeys, webOrigin } from "./passkeys.js";

const mask = (p: string, name?: string | null) => (name ? name : p.startsWith("@") ? p : /^\d/.test(p) ? `+${p.slice(0, 3)}••••${p.slice(-3)}` : "WhatsApp user");

export function transferView(t: PendingTransfer, contractId: string) {
  return {
    code: t.code,
    kind: t.kind ?? "send",
    amountUsd: t.amountUsd,
    currency: t.currency,
    quotedRate: t.quotedRate,
    status: t.status,
    fromMasked: mask(t.fromPhone, t.fromName),
    toMasked: mask(t.toPhone, t.toName),
    paidFromWallet: t.paidFrom ? `${t.paidFrom.slice(0, 4)}…${t.paidFrom.slice(-4)}` : null,
    contractId: t.contractTransferId != null && contractId ? contractId : null,
    contractTransferId: t.contractTransferId,
    txHashes: t.txHashes.map((h) => {
      const [label, hash] = h.includes("|") ? h.split("|") : ["Transaction", h];
      return { label, hash };
    }),
    deadline: t.deadline ?? null,
    partnerFeeUsd: t.partnerFeeUsd ?? null,
    feeCoveredUsd: t.feeCoveredUsd ?? null,
    declined: !!t.declined,
    autoPayout: !!t.autoPayout,
    payout: t.payout ? { method: t.payout.method, provider: t.payout.provider ?? null, ref: t.payout.method === "wallet" ? null : (t.payout.ref ?? null), wallet: t.payout.method === "wallet" ? (t.payout.account ?? null) : null } : null,
    error: t.status === "awaiting_payment" ? (t.error ?? null) : null,
    paying: t.status === "awaiting_payment" && t.depositId ? "card" : null,
    approved: !!t.approved,
  };
}

/** Short-lived sign-in: a 6-digit code sent to the user's own WhatsApp, then a signed token. */
class Sessions {
  private codes = new Map<string, { code: string; expires: number; tries: number }>();
  constructor(private secret: string) {}

  start(phone: string): string {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    this.codes.set(phone, { code, expires: Date.now() + 10 * 60_000, tries: 0 });
    return code;
  }

  verify(phone: string, code: string): boolean {
    const c = this.codes.get(phone);
    if (!c || c.expires < Date.now() || c.tries >= 5) return false;
    c.tries++;
    const ok = c.code.length === code.length && timingSafeEqual(Buffer.from(c.code), Buffer.from(code));
    if (ok) this.codes.delete(phone);
    return ok;
  }

  token(phone: string): string {
    const exp = Date.now() + 15 * 60_000;
    const body = `${phone}.${exp}`;
    return `${body}.${createHmac("sha256", this.secret).update(body).digest("hex")}`;
  }

  phoneFrom(token: string | undefined): string | null {
    if (!token) return null;
    const [phone, exp, sig] = token.split(".");
    if (!phone || !exp || !sig || Number(exp) < Date.now()) return null;
    const want = createHmac("sha256", this.secret).update(`${phone}.${exp}`).digest("hex");
    return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? phone : null;
  }
}

export interface Live {
  payments: Payments | null;
  chain: Record<string, unknown> | null;
  setupError: string | null;
}

/** Reads a JSON body or an HTML form post. */
async function body(c: any): Promise<Record<string, string>> {
  const type = c.req.header("content-type") ?? "";
  if (type.includes("application/json")) return (await c.req.json()) ?? {};
  const f = await c.req.parseBody();
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)]));
}
const isForm = (c: any) => !(c.req.header("content-type") ?? "").includes("application/json");

export function mountApi(app: Hono, cfg: Config, store: Store, wa: WhatsApp, ledger: Ledger, bot: Bot, master: string, live: Live) {
  const sessions = new Sessions(master);
  const passkeys = new Passkeys();
  const originOf = (c: any) => webOrigin(cfg.WEB_URL, c.req.header("x-web-origin") ?? c.req.header("origin"), siteHosts(cfg));

  app.use("/api/*", async (c, next) => {
    c.header("Access-Control-Allow-Origin", cfg.WEB_URL);
    c.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Web-Origin");
    c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
  });

  app.get("/api/status", (c) => c.json({ ready: !!live.payments, setupError: live.setupError, chain: live.chain, network: "testnet" }));

  // Card or bank payment: hands the sender to Stellar's test payment partner.
  app.post("/api/transfers/:code/pay", async (c) => {
    const code = c.req.param("code").toUpperCase();
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    try {
      const url = await live.payments.startCard(code);
      return isForm(c) ? c.redirect(url, 303) : c.json({ url });
    } catch (e: any) {
      console.error("[pay]", e);
      return isForm(c) ? c.redirect(`${cfg.WEB_URL}/r/${code}`, 303) : c.json({ error: String(e?.message ?? e) }, 400);
    }
  });

  // Receiver chooses where the money goes. The link's key proves it came to their own WhatsApp.
  // Account name check before a bank payout (see namecheck.ts). Same key check as claiming.
  app.post("/api/transfers/:code/name-check", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const f = await body(c);
    const t = await store.getTransfer(code);
    if (!t || !f.k || f.k !== bot.claimKey(code, t.toPhone)) return c.json({ error: "This link isn't valid. Ask the bot for a new one." }, 403);
    const r = checkName(t.currency, String(f.provider ?? ""), String(f.account ?? ""));
    return r.ok ? c.json(r) : c.json({ error: r.error }, 400);
  });

  app.post("/api/transfers/:code/claim", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const f = await body(c);
    const t = await store.getTransfer(code);
    if (!t || !f.k || f.k !== bot.claimKey(code, t.toPhone)) return c.json({ error: "This claim link isn't valid. Ask the bot for a new one." }, 403);
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    const method = f.method === "bank" ? "bank" : f.method === "wallet" ? "wallet" : "keep";
    let checked: ReturnType<typeof checkName> | null = null;
    if (method === "bank") {
      if (!f.account) return c.json({ error: "Fill in the account number and bank." }, 400);
      checked = checkName(t.currency, String(f.provider ?? ""), String(f.account));
      if (!checked.ok) return c.json({ error: checked.error }, 400);
    }
    if (t.status !== "funded") return c.json({ error: `This money is ${t.status.replace("_", " ")}.` }, 409);
    let payout: NonNullable<PendingTransfer["payout"]> = { method: "keep" };
    if (method === "bank" && checked?.ok) payout = { method, account: f.account, provider: checked.bank, name: checked.name };
    if (method === "wallet") {
      if (!f.address) return c.json({ error: "Paste your Stellar address." }, 400);
      try {
        const w = await live.payments.resolveWallet(f.address, f.memo);
        payout = { method, account: w.address, memo: w.memo ?? undefined, provider: "Stellar wallet" };
      } catch (e: any) {
        return c.json({ error: String(e?.message ?? e) }, 400);
      }
    }
    live.payments.claim(code, t.toPhone, payout, ["true", "on", "1"].includes(String(f.remember))).catch(() => undefined);
    return isForm(c) ? c.redirect(`${cfg.WEB_URL}/r/${code}`, 303) : c.json({ ok: true });
  });

  // Pay from any Stellar wallet (Freighter, xBull, LOBSTR, Albedo... through Stellar Wallets Kit on the web).
  // Step 1: StarSends builds the exact payment. Step 2: the wallet signs it and the page hands it back.
  app.post("/api/transfers/:code/wallet/build", async (c) => {
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    const f = await body(c);
    try {
      return c.json(await live.payments.walletPayBuild(c.req.param("code").toUpperCase(), String(f.account ?? "")));
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e).slice(0, 200) }, 400);
    }
  });
  // Local ways to pay (bank transfer, bank apps, USSD, Pix, SPEI, PSE, Nequi, Mercado Pago): the amount in each
  // country's money and a test account to pay into. Test network: the bank's side is simulated.
  app.get("/api/transfers/:code/local", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const t = await store.getTransfer(code);
    if (!t) return c.json({ error: "not found" }, 404);
    const quotes = CURRENCIES.map((cur) => ({ iso: cur.iso, country: cur.country, flag: cur.flag, currency: cur.code, amount: Math.ceil(t.amountUsd * (1e14 / Number(cur.mockPrice)) * 100) / 100 }));
    const digits = (n: number) => { let x = ""; for (const ch of createHash("sha256").update(code).digest("hex")) { if (x.length >= n) break; const d = parseInt(ch, 16) % 10; x += d; } return x; };
    const sender = CURRENCIES.find((cur) => t.fromPhone.startsWith(cur.dial))?.iso ?? null;
    return c.json({ code, amountUsd: t.amountUsd, status: t.status, sender, quotes, reference: `SS${code}`, // Test details start with TEST, so no real bank app can send real money to them.
      account: { number: `TEST${digits(10)}`, clabe: `TEST${digits(18)}`, cvu: `TEST${digits(22)}`, alias: `test.starsends.${code.toLowerCase()}`, pix: `TEST-PIX-STARSENDS-${code}`, name: "StarSends Test Bank (not a real bank)" } });
  });
  app.post("/api/transfers/:code/local/confirm", async (c) => {
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    const f = await body(c);
    try {
      await live.payments.localPay(c.req.param("code").toUpperCase(), String(f.method ?? "bank transfer"), String(f.country ?? ""));
      return c.json({ ok: true });
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e).slice(0, 200) }, 400);
    }
  });

  // Stellar's standard pay link (SEP-7): opens any wallet with the payment filled in; StarSends spots it by its memo.
  app.get("/api/transfers/:code/wallet/link", async (c) => {
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    try {
      return c.json(await live.payments.walletPayLink(c.req.param("code").toUpperCase()));
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e).slice(0, 200) }, 400);
    }
  });
  app.post("/api/transfers/:code/wallet/submit", async (c) => {
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    const f = await body(c);
    try {
      await live.payments.walletPaySubmit(c.req.param("code").toUpperCase(), String(f.xdr ?? ""));
      return c.json({ ok: true });
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e).slice(0, 240) }, 400);
    }
  });

  // SEP-2 federation: turns 2348012345678*starsends.online or username*starsends.online
  // (and the same names on starsends.vercel.app)
  // into the person's Stellar account, so LOBSTR, Vesseo, Freighter and other wallets can pay them.
  // Answers only for people who turned it on (type "my address" to the bot).
  app.get("/federation", async (c) => {
    c.header("Access-Control-Allow-Origin", "*");
    const q = String(c.req.query("q") ?? "");
    if (c.req.query("type") !== "name") return c.json({ detail: "Only name lookups are supported." }, 501);
    const at = q.lastIndexOf("*");
    if (at < 1 || !siteHosts(cfg).includes(q.slice(at + 1).toLowerCase()) || !live.payments) return c.json({ detail: "not found" }, 404);
    const u = await live.payments.lookupName(q.slice(0, at));
    return u ? c.json({ stellar_address: q, account_id: u.publicKey }) : c.json({ detail: "not found" }, 404);
  });

  // The receiver can send it back. Same key check as claiming.
  app.post("/api/transfers/:code/decline", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const f = await body(c);
    const t = await store.getTransfer(code);
    if (!t || !f.k || f.k !== bot.claimKey(code, t.toPhone)) return c.json({ error: "This link isn't valid. Ask the bot for a new one." }, 403);
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    try {
      await live.payments.decline(code, t.toPhone);
      return c.json({ ok: true });
    } catch (e: any) {
      return c.json({ error: `Couldn't send it back: ${String(e?.message ?? e).slice(0, 160)}` }, 400);
    }
  });

  // A live quote, read from the guarantee contract's own price check on Stellar,
  // so the number on the home page is the one the contract will lock.
  const quoteCache = new Map<string, { at: number; rate: number }>();
  app.get("/api/currencies", (c) => c.json(CURRENCIES.map(({ code, country, dial, flag, iso }) => ({ code, country, dial, flag, iso }))));
  app.get("/api/quote", async (c) => {
    if (!live.payments) return c.json({ error: "StarSends is still starting." }, 503);
    const usd = Math.min(Math.max(Number(c.req.query("usd") ?? 50) || 0, 0), 10000);
    const cur = byCode(c.req.query("currency") ?? cfg.PAYOUT_CURRENCY)?.code;
    if (!cur) return c.json({ error: "StarSends doesn't pay out in that currency yet." }, 400);
    try {
      let q = quoteCache.get(cur);
      if (!q || Date.now() - q.at > 30_000) {
        q = { at: Date.now(), rate: await ledger.quote(cur) };
        quoteCache.set(cur, q);
      }
      const fee = Math.round(usd * 0.01 * 100) / 100;
      return c.json({
        usd,
        fee,
        currency: cur,
        rate: q.rate,
        gets: cur === "USD" ? Math.round((usd - fee) * 100) / 100 : Math.round((usd - fee) * q.rate),
        readAt: q.at,
        contractId: String(live.chain?.guaranteeContract ?? cfg.GUARANTEE_CONTRACT_ID),
      });
    } catch (e: any) {
      return c.json({ error: "Couldn't read the rate just now." }, 502);
    }
  });

  // A WhatsApp stand-in for trying StarSends from the web without Meta's test number.
  // Only works for fictional 555-01xx numbers, which can never be real WhatsApp users.
  app.post("/api/sim/chat", async (c) => {
    const { phone, text, username } = await c.req.json<{ phone?: string; text?: string; username?: string }>();
    const p = phone ? normalisePhone(phone) : null;
    if (!p || !isSimPhone(p) || !text) return c.json({ error: "Use a demo number like +1 202 555 0101." }, 400);
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    try {
      // Demo phones can carry a demo WhatsApp username, the way Meta's webhook carries a real one.
      const name = cleanUsername(username);
      await bot.handle(p, text.slice(0, 200), name ? { username: `demo.${name.replace(/^demo\./, "")}` } : {});
    } catch (e: any) {
      console.error("[sim]", e);
      return c.json({ error: String(e?.message ?? e).slice(0, 200), messages: wa.simInbox(p) }, 500);
    }
    return c.json({ ok: true, messages: wa.simInbox(p) });
  });
  app.get("/api/sim/inbox", (c) => {
    const p = normalisePhone(c.req.query("phone") ?? "");
    if (!p || !isSimPhone(p)) return c.json({ error: "demo numbers only" }, 400);
    return c.json({ messages: wa.simInbox(p) });
  });

  app.get("/api/transfers/:code", async (c) => {
    const t = await store.getTransfer(c.req.param("code").toUpperCase());
    return t ? c.json(transferView(t, String(live.chain?.guaranteeContract ?? cfg.GUARANTEE_CONTRACT_ID))) : c.json({ error: "not found" }, 404);
  });

  app.post("/api/login/start", async (c) => {
    const { phone } = await c.req.json<{ phone?: string }>();
    const p = phone ? normalisePhone(phone) : null;
    // Same answer whether or not the number has an account, so numbers can't be probed.
    if (p && (await store.getUser(p))) {
      const code = sessions.start(p);
      await wa.text(p, `Your StarSends code is ${code}. It works for 10 minutes. If you didn't ask for it, ignore this message.`);
    }
    return c.json({ ok: true });
  });

  app.post("/api/login/verify", async (c) => {
    const { phone, code } = await c.req.json<{ phone?: string; code?: string }>();
    const p = phone ? normalisePhone(phone) : null;
    if (!p || !code || !sessions.verify(p, code.trim())) return c.json({ error: "That code didn't work. Ask for a new one." }, 401);
    const u = await store.getUser(p);
    if (!u) return c.json({ error: "No account for this number yet. Say hi to the bot on WhatsApp first." }, 404);
    return c.json({
      token: sessions.token(p),
      account: { approveSends: !!u.approveSends, autoTopup: u.autoTopup ?? null, publicKey: u.publicKey, balanceUsd: await ledger.balanceUsd(u.publicKey), selfCustody: u.selfCustody, stellarAddresses: u.shareAddress ? bot.stellarAddresses(u) : [], defaultPayout: u.defaultPayout ? { method: u.defaultPayout.method, label: bot.payoutLabel(u.defaultPayout) } : null },
    });
  });

  const authed = (c: any) => sessions.phoneFrom(c.req.header("authorization")?.replace(/^Bearer /, ""));

  app.post("/api/account/reveal", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u?.phraseEnc) return c.json({ error: "StarSends no longer holds a copy of this key." }, 410);
    const phrase = decrypt(u.phraseEnc, master);
    await wa.text(phone, "Your StarSends recovery phrase was just shown on the web. If that wasn't you, message us now.");
    return c.json({ phrase, secretKey: keypairFromPhrase(phrase).secret() });
  });

  // Where money sent to this person goes on its own. "ask" clears it.
  app.post("/api/account/default", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    const f = await body(c);
    let d: User["defaultPayout"] = null;
    if (f.method === "keep") d = { method: "keep" };
    else if (f.method === "bank") {
      if (!f.account || !f.provider || !f.name) return c.json({ error: "Fill in the account, provider and name." }, 400);
      d = { method: "bank", account: String(f.account), provider: String(f.provider), name: String(f.name) };
    } else if (f.method === "wallet") {
      if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
      try {
        const w = await live.payments.resolveWallet(String(f.address ?? ""), f.memo ? String(f.memo) : undefined);
        d = { method: "wallet", account: w.address, memo: w.memo ?? undefined, provider: "Stellar wallet" };
      } catch (e: any) {
        return c.json({ error: String(e?.message ?? e) }, 400);
      }
    } else if (f.method !== "ask") return c.json({ error: "Pick where your money goes." }, 400);
    await store.putUser({ ...u, defaultPayout: d });
    await wa.text(phone, d ? `Done. Money sent to you now goes to ${bot.payoutLabel(d)}, on its own. If that wasn't you, message us now.` : "Done. I'll ask you each time where money sent to you goes.");
    return c.json({ ok: true, defaultPayout: d ? { method: d.method, label: bot.payoutLabel(d) } : null });
  });

  // Add money to your own balance from the account page. Payment happens on the pay page, like a send.
  app.post("/api/account/topup", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const f = await body(c);
    const amount = Math.round(Number(f.amount) * 100) / 100;
    if (!(amount >= 1 && amount <= 1000)) return c.json({ error: "You can add from $1 to $1,000 at a time." }, 400);
    const t = await bot.newTopup(phone, amount);
    return c.json({ code: t.code });
  });

  // Auto top-up settings. On the test network StarSends' test money stands in for the saved card.
  app.post("/api/account/auto", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    const f = await body(c);
    let a: User["autoTopup"] = null;
    if (f.off !== "true" && (f as any).off !== true) {
      const below = Number(f.below), add = Number(f.add);
      if (!(below >= 1 && below <= 500 && add >= 5 && add <= 1000)) return c.json({ error: "Pick when to top up and how much to add." }, 400);
      a = { below, add };
    }
    await store.putUser({ ...u, autoTopup: a });
    await wa.text(phone, a ? `Auto top-up is on: when your balance drops below $${a.below.toFixed(2)}, StarSends adds $${a.add.toFixed(2)}. If that wasn't you, message us now.` : "Auto top-up is off.");
    if (a && live.payments) live.payments.autoTopup(phone).catch(() => undefined);
    return c.json({ ok: true, autoTopup: a });
  });

  // Face ID or fingerprint approval for sends (passkeys).
  app.post("/api/account/passkey/options", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    return c.json(await passkeys.registerOptions(u, originOf(c)));
  });
  app.post("/api/account/passkey/register", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    try {
      const key = await passkeys.register(u, await c.req.json());
      await store.putUser({ ...u, passkeys: [...(u.passkeys ?? []), key].slice(-5), approveSends: true });
      await wa.text(phone, "Fingerprint or face approval is on. From now on, every send from your StarSends balance needs your phone to approve it. If that wasn't you, message us now.");
      return c.json({ ok: true });
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e) }, 400);
    }
  });
  app.post("/api/account/passkey/off", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    await store.putUser({ ...u, passkeys: [], approveSends: false });
    await wa.text(phone, "Fingerprint or face approval is off. Sends from your balance take one tap again. If that wasn't you, message us now.");
    return c.json({ ok: true });
  });
  // Approving one send: no sign-in needed, because only the sender's own device can make this signature.
  app.get("/api/transfers/:code/approve/options", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const t = await store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment" || t.kind === "topup") return c.json({ error: "This send isn't waiting for approval." }, 400);
    const u = await store.getUser(t.fromPhone);
    if (!u?.approveSends || !u.passkeys?.length) return c.json({ error: "Fingerprint or face approval isn't on for this account." }, 400);
    return c.json(await passkeys.approveOptions(code, u, originOf(c)));
  });
  app.post("/api/transfers/:code/approve", async (c) => {
    const code = c.req.param("code").toUpperCase();
    if (!live.payments) return c.json({ error: "StarSends is still starting. Try again in a minute." }, 503);
    const t = await store.getTransfer(code);
    if (!t || t.status !== "awaiting_payment" || t.kind === "topup") return c.json({ error: "This send isn't waiting for approval." }, 400);
    const u = await store.getUser(t.fromPhone);
    if (!u?.approveSends) return c.json({ error: "Fingerprint or face approval isn't on for this account." }, 400);
    try {
      const key = await passkeys.approve(code, u, await c.req.json());
      await store.putUser({ ...u, passkeys: (u.passkeys ?? []).map((p) => (p.id === key.id ? key : p)) });
      t.approved = true;
      await store.putTransfer(t);
      await live.payments.payFromBalance(code, t.fromPhone, true);
      return c.json({ ok: true });
    } catch (e: any) {
      return c.json({ error: String(e?.message ?? e) }, 400);
    }
  });

  app.post("/api/account/take-control", async (c) => {
    const phone = authed(c);
    if (!phone) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u) return c.json({ error: "No account." }, 404);
    await store.putUser({ ...u, phraseEnc: null, selfCustody: true });
    await wa.text(phone, "Done. StarSends deleted its copy of your key. Only you can move this money now, from your own Stellar wallet.");
    return c.json({ ok: true });
  });

  return { bot };
}
