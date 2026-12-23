import { createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.js";

const GRAPH = "https://graph.facebook.com/v23.0";

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function validSignature(rawBody: string, header: string | undefined, appSecret: string): boolean {
  if (!appSecret) return false;
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header.slice(7), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface Incoming {
  from: string; // sender's WhatsApp number, digits
  text: string;
  messageId: string;
}

/** Pulls text messages out of a Cloud API webhook payload. */
export function incomingMessages(payload: any): Incoming[] {
  const out: Incoming[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      for (const m of change?.value?.messages ?? []) {
        const text = m.type === "text" ? m.text?.body : m.type === "interactive" ? (m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id) : m.type === "button" ? m.button?.payload : undefined;
        if (typeof text === "string" && m.from) out.push({ from: String(m.from), text, messageId: String(m.id) });
      }
    }
  }
  return out;
}

/** Fictional NANP numbers (555-0100 to 555-0199) used by the web demo chat. They can never be real WhatsApp users. */
export const isSimPhone = (p: string) => /^1\d{3}55501\d{2}$/.test(p);

export interface SimMessage { at: number; text: string; buttons?: { id: string; title: string }[]; link?: { label: string; url: string } }

export class WhatsApp {
  private sim = new Map<string, SimMessage[]>();
  constructor(private cfg: Config) {}

  simInbox(phone: string): SimMessage[] {
    return this.sim.get(phone) ?? [];
  }

  private async post(body: any) {
    if (isSimPhone(String(body?.to ?? ""))) {
      const list = this.sim.get(body.to) ?? [];
      const i = body.interactive;
      list.push({
        at: Date.now(),
        text: body.text?.body ?? i?.body?.text ?? "",
        buttons: i?.type === "button" ? i.action.buttons.map((b: any) => b.reply) : undefined,
        link: i?.type === "cta_url" ? { label: i.action.parameters.display_text, url: i.action.parameters.url } : undefined,
      });
      this.sim.set(body.to, list.slice(-50));
      return;
    }
    if (!this.cfg.WHATSAPP_TOKEN || !this.cfg.WHATSAPP_PHONE_NUMBER_ID) {
      console.log("[whatsapp:dry-run]", JSON.stringify(body));
      return;
    }
    const res = await fetch(`${GRAPH}/${this.cfg.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.cfg.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...(body as object) }),
    });
    if (!res.ok) console.error("[whatsapp] send failed", res.status, await res.text());
  }

  text(to: string, body: string) {
    return this.post({ to, type: "text", text: { body, preview_url: true } });
  }

  /** A message with one button that opens a web page. */
  link(to: string, body: string, label: string, url: string) {
    return this.post({
      to,
      type: "interactive",
      interactive: { type: "cta_url", body: { text: body }, action: { name: "cta_url", parameters: { display_text: label.slice(0, 20), url } } },
    });
  }

  /** Up to three quick-reply buttons. Each id comes back as the user's message. */
  buttons(to: string, body: string, buttons: { id: string; title: string }[]) {
    return this.post({
      to,
      type: "interactive",
      interactive: { type: "button", body: { text: body }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
    });
  }
}
