// Parses what people type to the bot. Plain words only: the bot speaks in
// dollars and local money, never in crypto terms.

export type Command =
  | { kind: "help" }
  | { kind: "balance" }
  | { kind: "send"; amount: number; to: string; currency?: string }
  | { kind: "claim"; code: string }
  | { kind: "pay"; code: string }
  | { kind: "cancel"; code: string }
  | { kind: "decline"; code: string }
  | { kind: "account" }
  | { kind: "history" }
  | { kind: "address" }
  | { kind: "default"; set?: "keep" | "ask" }
  | { kind: "unknown"; text: string };

const SEND = /^\s*(?:send|pay)\s+\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?)?\s+(?:to\s+)?(@[a-z0-9._]{2,35}|\+?[\d\s()-]{8,20}?)(?:\s+(?:in\s+)?([a-z]{3}))?\s*$/i;
const CLAIM = /^\s*claim\s+([A-Z0-9]{6,12})\s*$/i;

export function parse(text: string): Command {
  const t = text.trim();
  if (/^(hi|hello|hey|help|menu|start|\?)$/i.test(t)) return { kind: "help" };
  if (/^(balance|bal)$/i.test(t)) return { kind: "balance" };
  if (/^(account|my account|keys?|wallet)$/i.test(t)) return { kind: "account" };
  if (/^(history|activity)$/i.test(t)) return { kind: "history" };
  if (/^(my\s+)?(stellar\s+)?address$/i.test(t)) return { kind: "address" };
  if (/^(my\s+)?default$|^where (does )?my money go(es)?\??$/i.test(t)) return { kind: "default" };
  if (/^default\s+(keep|dollars|ask)$/i.test(t)) return { kind: "default", set: /ask/i.test(t) ? "ask" : "keep" };
  const s = SEND.exec(t);
  if (s) {
    const amount = Number(s[1].replace(",", "."));
    if (amount > 0) return s[3] ? { kind: "send", amount, to: s[2].toLowerCase(), currency: s[3].toUpperCase() } : { kind: "send", amount, to: s[2].toLowerCase() };
  }
  const c = CLAIM.exec(t);
  if (c) return { kind: "claim", code: c[1].toUpperCase() };
  const p = /^\s*pay\s+([A-Z0-9]{6,12})\s*$/i.exec(t);
  if (p) return { kind: "pay", code: p[1].toUpperCase() };
  const x = /^\s*cancel\s+([A-Z0-9]{6,12})\s*$/i.exec(t);
  if (x) return { kind: "cancel", code: x[1].toUpperCase() };
  const d = /^\s*decline\s+([A-Z0-9]{6,12})\s*$/i.exec(t);
  if (d) return { kind: "decline", code: d[1].toUpperCase() };
  return { kind: "unknown", text: t };
}
