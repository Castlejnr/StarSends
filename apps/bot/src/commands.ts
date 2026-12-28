// Parses what people type to the bot. Plain words only: the bot speaks in
// dollars and local money, never in crypto terms.

export type Command =
  | { kind: "help" }
  | { kind: "balance" }
  | { kind: "add"; amount?: number } // add money to their own StarSends balance (paid on the web page, never in the chat)
  | { kind: "other"; code: string } // pay a send another way than the balance
  | { kind: "auto"; set?: "on" | "off"; below?: number; add?: number } // auto top-up when the balance runs low
  | { kind: "send"; amount: number; to: string; currency?: string }
  | { kind: "claim"; code: string }
  | { kind: "pay"; code: string }
  | { kind: "cancel"; code: string }
  | { kind: "decline"; code: string }
  | { kind: "account" }
  | { kind: "history" }
  | { kind: "address" }
  | { kind: "default"; set?: "keep" | "ask" }
  | { kind: "pick"; to: string; name?: string; currency?: string } // a shared contact, or a tap on a recent person
  | { kind: "who" } // "send" on its own: who to?
  | { kind: "amount"; amount: number } // a bare amount, for the person just picked
  | { kind: "someone_new" }
  | { kind: "delete"; confirm?: boolean } // "delete my data": removes what StarSends keeps about them
  | { kind: "unknown"; text: string };

const SEND = /^\s*(?:send|pay)\s+\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?)?\s+(?:to\s+)?(@[a-z0-9._]{2,35}|\+?[\d\s()-]{8,20}?)(?:\s+(?:in\s+)?([a-z]{3}))?\s*$/i;
// Who to: @username, a phone number, or a name the sender used before ("ana").
const WHO = String.raw`(@[a-z0-9._]{2,35}|\+?[\d\s()-]{8,20}?|[a-z][a-z'.-]{1,20}(?:\s[a-z][a-z'.-]{1,20})?)`;
const AMT = String.raw`\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?|\$)?`;
const SEND_NAME_FIRST = new RegExp(String.raw`^\s*(?:send|pay)\s+(?:to\s+)?${WHO}\s+${AMT}\s*$`, "i");
const AMOUNT_TO = new RegExp(String.raw`^\s*${AMT}\s+to\s+${WHO}\s*$`, "i");
const SEND_TO_NAME = new RegExp(String.raw`^\s*(?:send|pay)\s+${AMT}\s+(?:to\s+)?${WHO}\s*$`, "i");
const RESERVED = /^(to|me|my|the|money|balance|from)$/i;
const target = (w: string) => (/^[@+\d(]/.test(w) ? w.toLowerCase() : `name:${w.toLowerCase().replace(/\s+/g, " ")}`);
const num = (a: string) => Number(a.replace(",", "."));
const CLAIM = /^\s*claim\s+([A-Z0-9]{6,12})\s*$/i;

export function parse(text: string): Command {
  const t = text.trim();
  if (/^(hi|hello|hey|help|menu|start|\?)$/i.test(t)) return { kind: "help" };
  if (/^(balance|bal|my balance)$/i.test(t)) return { kind: "balance" };
  const add = /^\s*(?:add|add money|add cash|top\s?up|deposit|fund)(?:\s+(?:my\s+balance\s+)?\$?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?)?)?\s*$/i.exec(t);
  if (add) return add[1] ? { kind: "add", amount: num(add[1]) } : { kind: "add" };
  const au = /^\s*auto(?:[\s-]*top[\s-]*up)?(?:\s+(on|off|\$?\d+(?:[.,]\d{1,2})?\s+\$?\d+(?:[.,]\d{1,2})?))?\s*$/i.exec(t);
  if (au) {
    if (!au[1]) return { kind: "auto" };
    if (/^(on|off)$/i.test(au[1])) return { kind: "auto", set: au[1].toLowerCase() as "on" | "off" };
    const [b, a] = au[1].replace(/\$/g, "").trim().split(/\s+/).map(num);
    return { kind: "auto", set: "on", below: b, add: a };
  }
  const oth = /^\s*other\s+([A-Z0-9]{6,12})\s*$/i.exec(t);
  if (oth) return { kind: "other", code: oth[1].toUpperCase() };
  if (/^(account|my account|keys?|wallet)$/i.test(t)) return { kind: "account" };
  if (/^(history|activity)$/i.test(t)) return { kind: "history" };
  if (/^(my\s+)?(stellar\s+)?address$/i.test(t)) return { kind: "address" };
  if (/^(my\s+)?default$|^where (does )?my money go(es)?\??$/i.test(t)) return { kind: "default" };
  if (/^default\s+(keep|dollars|ask)$/i.test(t)) return { kind: "default", set: /ask/i.test(t) ? "ask" : "keep" };
  // A contact shared in WhatsApp arrives as "[contact] +<number> <their name>".
  // The web demo adds "#MXN" for its fictional numbers, which have no country of their own.
  const ct = /^\[contact\]\s+\+?(\d{8,15})(?:\s+(.{1,60}?))?(?:\s+#([a-z]{3}))?$/i.exec(t);
  if (ct) return { kind: "pick", to: `+${ct[1]}`, ...(ct[2] ? { name: ct[2].trim() } : {}), ...(ct[3] ? { currency: ct[3].toUpperCase() } : {}) };
  const pk = /^pick\s+(\+?\d{8,15}|@[a-z0-9._]{2,35}|u:\S+?)(?:\s+#([a-z]{3}))?$/i.exec(t);
  if (pk) return { kind: "pick", to: pk[1].startsWith("@") ? pk[1].toLowerCase() : pk[1], ...(pk[2] ? { currency: pk[2].toUpperCase() } : {}) };
  if (/^delete my data now$/i.test(t)) return { kind: "delete", confirm: true };
  if (/^(delete|erase|remove|forget)\s+(all\s+)?(my\s+)?(data|account|details|info)$/i.test(t)) return { kind: "delete" };
  if (/^(send|pay|send money|transfer)$/i.test(t)) return { kind: "who" };
  if (/^someone new$/i.test(t)) return { kind: "someone_new" };
  const bare = new RegExp(String.raw`^${AMT}$`, "i").exec(t);
  if (bare && num(bare[1]) > 0) return { kind: "amount", amount: num(bare[1]) };
  const s = SEND.exec(t);
  if (s) {
    const amount = num(s[1]);
    if (amount > 0) return s[3] ? { kind: "send", amount, to: s[2].toLowerCase(), currency: s[3].toUpperCase() } : { kind: "send", amount, to: s[2].toLowerCase() };
  }
  for (const [re, ai, wi] of [[SEND_TO_NAME, 1, 2], [SEND_NAME_FIRST, 2, 1], [AMOUNT_TO, 1, 2]] as const) {
    const m = re.exec(t);
    if (m && num(m[ai]) > 0 && !RESERVED.test(m[wi].trim())) return { kind: "send", amount: num(m[ai]), to: target(m[wi].trim()) };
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
