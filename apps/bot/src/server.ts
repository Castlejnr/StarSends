import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { Bot, type Ledger } from "./bot.js";
import { config } from "./config.js";
import { TestnetLedger } from "./ledger.js";
import { FileStore } from "./store.js";
import { WhatsApp, incomingMessages, validSignature } from "./whatsapp.js";
import { mountApi } from "./api.js";

const store = new FileStore(process.env.STORE_FILE ?? null);
const wa = new WhatsApp(config);
const ledger: Ledger = new TestnetLedger(config);
const bot = new Bot(config, store, wa, ledger);
const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));
mountApi(app, config, store, wa, ledger, bot);

// Meta calls this once to confirm the webhook URL.
app.get("/webhook", (c) => {
  const q = c.req.query();
  if (q["hub.mode"] === "subscribe" && config.WHATSAPP_VERIFY_TOKEN && q["hub.verify_token"] === config.WHATSAPP_VERIFY_TOKEN) {
    return c.text(q["hub.challenge"] ?? "");
  }
  return c.text("forbidden", 403);
});

const seen = new Set<string>();
app.post("/webhook", async (c) => {
  const raw = await c.req.text();
  if (!validSignature(raw, c.req.header("x-hub-signature-256"), config.WHATSAPP_APP_SECRET)) {
    return c.text("bad signature", 401);
  }
  const payload = JSON.parse(raw);
  for (const m of incomingMessages(payload)) {
    if (seen.has(m.messageId)) continue; // Meta can deliver the same message twice
    seen.add(m.messageId);
    bot.handle(m.from, m.text).catch((e) => console.error("[bot]", e));
  }
  return c.text("ok");
});

serve({ fetch: app.fetch, port: config.PORT }, (i) => console.log(`StarSends bot on :${i.port}`));
