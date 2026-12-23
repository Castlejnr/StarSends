import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Hono } from "hono";
import type { Bot, Ledger } from "./bot.js";
import type { Config } from "./config.js";
import { decrypt, normalisePhone } from "./crypto.js";
import type { PendingTransfer, Store } from "./store.js";
import { keypairFromPhrase } from "./wallet.js";
import type { WhatsApp } from "./whatsapp.js";

const mask = (p: string) => `+${p.slice(0, 3)}••••${p.slice(-3)}`;

export function transferView(t: PendingTransfer, contractId: string) {
  return {
    code: t.code,
    amountUsd: t.amountUsd,
    currency: t.currency,
    quotedRate: t.quotedRate,
    status: t.status,
    fromMasked: mask(t.fromPhone),
    toMasked: mask(t.toPhone),
    contractId: t.contractTransferId ? contractId : null,
    contractTransferId: t.contractTransferId,
    txHashes: t.txHashes.map((h) => {
      const [label, hash] = h.includes("|") ? h.split("|") : ["Transaction", h];
      return { label, hash };
    }),
    deadline: null as number | null,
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

export function mountApi(app: Hono, cfg: Config, store: Store, wa: WhatsApp, ledger: Ledger, bot: Bot) {
  const sessions = new Sessions(cfg.MASTER_KEY ?? "dev-only");

  app.use("/api/*", async (c, next) => {
    c.header("Access-Control-Allow-Origin", cfg.WEB_URL);
    c.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
  });

  app.get("/api/transfers/:code", async (c) => {
    const t = await store.getTransfer(c.req.param("code").toUpperCase());
    return t ? c.json(transferView(t, cfg.GUARANTEE_CONTRACT_ID)) : c.json({ error: "not found" }, 404);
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
      account: { publicKey: u.publicKey, balanceUsd: await ledger.balanceUsd(u.publicKey), selfCustody: u.selfCustody },
    });
  });

  const authed = (c: any) => sessions.phoneFrom(c.req.header("authorization")?.replace(/^Bearer /, ""));

  app.post("/api/account/reveal", async (c) => {
    const phone = authed(c);
    if (!phone || !cfg.MASTER_KEY) return c.json({ error: "Please sign in again." }, 401);
    const u = await store.getUser(phone);
    if (!u?.phraseEnc) return c.json({ error: "StarSends no longer holds a copy of this key." }, 410);
    const phrase = decrypt(u.phraseEnc, cfg.MASTER_KEY);
    await wa.text(phone, "Your StarSends recovery phrase was just shown on the web. If that wasn't you, message us now.");
    return c.json({ phrase, secretKey: keypairFromPhrase(phrase).secret() });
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
