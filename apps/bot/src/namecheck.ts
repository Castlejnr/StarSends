// Account name check: before money is paid out to a bank or mobile money account, the receiver sees the
// name the bank has on that account and confirms it, the way Nigerian banking apps show the name from a
// NIBSS name enquiry the moment the number and bank are in.
//
// On mainnet each country has its own lookup:
//   Nigeria: NIBSS name enquiry, through Paystack (GET /bank/resolve?account_number=&bank_code=) or Flutterwave
//   Brazil: the Pix directory (DICT) returns the key holder's name before a Pix is sent
//   Mexico: SPEI checks the CLABE; the first 3 digits of a CLABE name the bank
//   Argentina: the CBU/CVU or alias lookup (COELSA) returns the holder's name
//   Colombia, Ecuador, El Salvador: the payout partner's account check
// On the Stellar test network there is no bank behind it, so the name is made up from the number and the
// page says so.
import { createHash } from "node:crypto";

export type NameCheck = { ok: true; name: string; bank: string; simulated: true; via: string } | { ok: false; error: string };

const VIA: Record<string, string> = {
  NGN: "NIBSS name enquiry, through Paystack",
  BRL: "the Pix directory (DICT)",
  MXN: "the SPEI CLABE check",
  ARS: "the CBU, CVU or alias lookup",
  COP: "the payout partner's account check",
  USD: "the payout partner's account check",
};

/** Digits an account number must have, per currency (null: any length from 6). */
const LENGTH: Record<string, number | null> = { NGN: 10, MXN: 18, ARS: 22, BRL: null, COP: null, USD: null };

/** Banks a Mexican CLABE's first three digits point to. */
export const CLABE_BANKS: Record<string, string> = { "002": "Banamex", "012": "BBVA México", "014": "Santander", "072": "Banorte", "638": "Nu México", "722": "Mercado Pago" };

const FIRST = ["Ada", "Chinedu", "Amaka", "Tunde", "Ngozi", "Emeka", "Funke", "Bola", "Mariana", "Lucas", "Camila", "Diego", "Sofía", "Mateo", "Valentina", "Juan"];
const LAST = ["Okafor", "Adeyemi", "Eze", "Bello", "Nwosu", "Okeke", "Silva", "Santos", "García", "Rodríguez", "López", "Martínez", "Gómez", "Pérez"];

export function checkName(currency: string, bank: string, account: string): NameCheck {
  const cur = currency.toUpperCase();
  const raw = account.trim();
  const isAlias = (cur === "BRL" || cur === "ARS") && /[a-z@.]/i.test(raw);
  const digits = raw.replace(/\D/g, "");
  if (!bank.trim() && !(cur === "MXN" && CLABE_BANKS[digits.slice(0, 3)])) return { ok: false, error: "Pick the bank first." };
  const need = LENGTH[cur] ?? null;
  if (!isAlias) {
    if (need && digits.length !== need) return { ok: false, error: `That number should have ${need} digits.` };
    if (!need && digits.length < 6) return { ok: false, error: "That number looks too short." };
  } else if (raw.length < 5) return { ok: false, error: "That key looks too short." };
  const resolvedBank = cur === "MXN" && CLABE_BANKS[digits.slice(0, 3)] ? CLABE_BANKS[digits.slice(0, 3)] : bank.trim();
  const h = createHash("sha256").update(`${cur}:${resolvedBank}:${isAlias ? raw.toLowerCase() : digits}`).digest();
  const name = `${FIRST[h[0] % FIRST.length]} ${LAST[h[1] % LAST.length]}`.toUpperCase();
  return { ok: true, name, bank: resolvedBank, simulated: true, via: VIA[cur] ?? VIA.USD };
}
