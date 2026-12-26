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

/** Subscribes this app to the WhatsApp Business Account, so Meta delivers its messages to our webhook. Safe to repeat. */
export async function subscribeApp(cfg: Config): Promise<void> {
  if (!cfg.WHATSAPP_TOKEN || !cfg.WHATSAPP_WABA_ID) return;
  try {
    const res = await fetch(`${GRAPH}/${cfg.WHATSAPP_WABA_ID}/subscribed_apps`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.WHATSAPP_TOKEN}` },
    });
    console.log("[whatsapp] subscribe app to WABA", res.status, (await res.text()).slice(0, 200));
  } catch (e) {
    console.error("[whatsapp] subscribe app failed", String(e));
  }
}

export interface Incoming {
  from: string; // sender's WhatsApp number (digits), or "u:<BSUID>" when WhatsApp hides the number behind a username
  text: string;
  messageId: string;
  username?: string; // WhatsApp username, lower case, no @
  bsuid?: string; // business-scoped user id, like "NG.1234..."
}

/** WhatsApp usernames: letters, digits, dots and underscores. Stored lower case without the @. */
export const cleanUsername = (u: unknown): string | undefined => {
  const s = typeof u === "string" ? u.trim().replace(/^@/, "").toLowerCase() : "";
  return /^[a-z0-9._]{2,35}$/.test(s) ? s : undefined;
};

/**
 * Pulls text messages out of a Cloud API webhook payload.
 * With WhatsApp usernames, Meta adds the user's business-scoped id (from_user_id,
 * contacts[].user_id) and username (contacts[].profile.username), and may leave out
 * the phone number (from). StarSends keys such a user by "u:<BSUID>".
 */
export function incomingMessages(payload: any): Incoming[] {
  const out: Incoming[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const contacts: any[] = change?.value?.contacts ?? [];
      for (const m of change?.value?.messages ?? []) {
        // A shared contact becomes "[contact] +<number> <name>", so the bot can ask "How much to Ana?".
        const shared = m.type === "contacts" ? m.contacts?.[0] : undefined;
        const sharedNum = shared ? String(shared.phones?.find((p: any) => p?.wa_id)?.wa_id ?? shared.phones?.[0]?.phone ?? "").replace(/\D/g, "") : "";
        const sharedName = shared ? String(shared.name?.first_name ?? shared.name?.formatted_name ?? "").replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 40) : "";
        const text = m.type === "text" ? m.text?.body : m.type === "interactive" ? (m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id) : m.type === "button" ? m.button?.payload : shared ? (sharedNum ? `[contact] +${sharedNum}${sharedName ? ` ${sharedName}` : ""}` : "[contact]") : undefined;
        const bsuid = typeof m.from_user_id === "string" ? m.from_user_id : undefined;
        const contact = contacts.find((c) => (m.from && c?.wa_id === m.from) || (bsuid && c?.user_id === bsuid)) ?? (contacts.length === 1 ? contacts[0] : undefined);
        const from = m.from ? String(m.from).replace(/\D/g, "") : bsuid ? `u:${bsuid}` : "";
        if (typeof text === "string" && from) out.push({ from, text, messageId: String(m.id), username: cleanUsername(contact?.profile?.username), bsuid });
      }
    }
  }
  return out;
}

/** Fictional NANP numbers (555-0100 to 555-0199) used by the web demo chat. They can never be real WhatsApp users. */
export const isSimPhone = (p: string) => /^1\d{3}55501\d{2}$/.test(p);

export interface SimMessage { at: number; text: string; buttons?: { id: string; title: string }[]; list?: boolean; link?: { label: string; url: string } }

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
        text: body.text?.body ?? i?.body?.text ?? (body.template ? `[${body.template.name}] ${body.template.components[0].parameters.map((p: any) => p.text).join(" · ")}` : ""),
        buttons: i?.type === "button" ? i.action.buttons.map((b: any) => b.reply) : i?.type === "list" ? i.action.sections.flatMap((sec: any) => sec.rows.map((r: any) => ({ id: r.id, title: r.title }))) : undefined,
        list: i?.type === "list" ? true : undefined,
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
      // A user known only by username gets messages through their business-scoped id ("recipient"), not a number.
      body: JSON.stringify(String(body.to).startsWith("u:") ? { messaging_product: "whatsapp", ...body, to: undefined, recipient: String(body.to).slice(2) } : { messaging_product: "whatsapp", ...(body as object) }),
    });
    if (!res.ok) console.error("[whatsapp] send failed", res.status, await res.text());
    else console.log("[whatsapp] sent", body.type);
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

  /** An approved template, the only kind of message WhatsApp lets a business start outside the 24-hour window. */
  template(to: string, name: string, lang: string, params: string[], urlSuffix?: string) {
    const components: any[] = [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }];
    if (urlSuffix) components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: urlSuffix }] });
    return this.post({ to, type: "template", template: { name, language: { code: lang }, components } });
  }

  /** Up to three quick-reply buttons. Each id comes back as the user's message. */
  buttons(to: string, body: string, buttons: { id: string; title: string }[]) {
    return this.post({
      to,
      type: "interactive",
      interactive: { type: "button", body: { text: body }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) } },
    });
  }

  /** A list of up to 10 rows behind one button (WhatsApp's pick list). Each row id comes back as the user's message. */
  list(to: string, body: string, button: string, rows: { id: string; title: string; description?: string }[]) {
    return this.post({
      to,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: body },
        action: { button: button.slice(0, 20), sections: [{ title: "People", rows: rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }] },
      },
    });
  }
}
