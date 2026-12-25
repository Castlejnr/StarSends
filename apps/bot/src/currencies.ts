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
  flag: string;
  mockPrice: bigint;
}

export const CURRENCIES: Currency[] = [
  { code: "NGN", country: "Nigeria", dial: "234", flag: "🇳🇬", mockPrice: 66000000000n }, // about 1,515 per USD
  { code: "MXN", country: "Mexico", dial: "52", flag: "🇲🇽", mockPrice: 5017561465128n }, // about 19.93
  { code: "COP", country: "Colombia", dial: "57", flag: "🇨🇴", mockPrice: 28735632184n }, // about 3,480
  { code: "ARS", country: "Argentina", dial: "54", flag: "🇦🇷", mockPrice: 61387354205n }, // about 1,629
];

export const byCode = (code: string) => CURRENCIES.find((c) => c.code === code.toUpperCase());

/** The receiver's money: named in the command if given, else from their country code, else the default. */
export function currencyFor(phone: string, named: string | undefined, fallback: string): string {
  if (named && byCode(named)) return named.toUpperCase();
  const c = CURRENCIES.find((c) => phone.startsWith(c.dial));
  return c?.code ?? fallback;
}
