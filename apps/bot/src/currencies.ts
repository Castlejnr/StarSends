// Where StarSends pays out. Picked from where Stellar is actually used to move and
// cash out money (MoneyGram's busiest Stellar cash-out countries, LatAm wallets on
// Stellar) and where WhatsApp is the main messaging app. Nigeria was the first.
//
// mockPrice: USD value of one unit of local money, 14 decimals, used only by the
// labelled mock price feed on testnet (Reflector has no feed for these). Rates
// are mid-market on Dec 24, 2026.
export interface Currency {
  code: string;
  country: string;
  dial: string; // country calling code, no +
  iso: string; // ISO 3166 country code, the prefix of a WhatsApp business-scoped user id
  flag: string;
  mockPrice: bigint;
}

export const CURRENCIES: Currency[] = [
  { code: "NGN", country: "Nigeria", dial: "234", iso: "NG", flag: "🇳🇬", mockPrice: 66000000000n }, // about 1,515 per USD
  { code: "MXN", country: "Mexico", dial: "52", iso: "MX", flag: "🇲🇽", mockPrice: 5017561465128n }, // about 19.93
  { code: "COP", country: "Colombia", dial: "57", iso: "CO", flag: "🇨🇴", mockPrice: 28735632184n }, // about 3,480
  { code: "ARS", country: "Argentina", dial: "54", iso: "AR", flag: "🇦🇷", mockPrice: 61387354205n }, // about 1,629
  { code: "BRL", country: "Brazil", dial: "55", iso: "BR", flag: "🇧🇷", mockPrice: 17703188344221n }, // about 5.65 (Dec 25, 2026)
  // Ecuador and El Salvador use the US dollar, so the receiver gets dollars with no exchange.
  { code: "USD", country: "Ecuador", dial: "593", iso: "EC", flag: "🇪🇨", mockPrice: 100000000000000n },
  { code: "USD", country: "El Salvador", dial: "503", iso: "SV", flag: "🇸🇻", mockPrice: 100000000000000n },
];

/** Each payout currency once (Ecuador and El Salvador share the dollar, and one payout partner). */
export const PAYOUT_CODES = [...new Set(CURRENCIES.map((c) => c.code))];

export const byCode = (code: string) => CURRENCIES.find((c) => c.code === code.toUpperCase());

/** The receiver's money: named in the command if given, else from their country code, else the default. */
export function currencyFor(phone: string, named: string | undefined, fallback: string): string {
  if (named && byCode(named)) return named.toUpperCase();
  // A WhatsApp user who hides their number is known by an id that starts with their country, like "NG.1234".
  const iso = /^u:([A-Z]{2})\./.exec(phone)?.[1];
  // Longest calling code first, so +593 (Ecuador) is never read as another country.
  const byDial = [...CURRENCIES].sort((a, b) => b.dial.length - a.dial.length);
  const c = iso ? CURRENCIES.find((c) => c.iso === iso) : /^\d/.test(phone) ? byDial.find((c) => phone.startsWith(c.dial)) : undefined;
  return c?.code ?? fallback;
}
