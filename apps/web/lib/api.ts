// The web pages talk to the StarSends bot server. Its address is set in the
// Vercel project as NEXT_PUBLIC_API_URL once the server is hosted.
// Previews talk to a separate test bot (set only for preview builds), production to the live one.
export const API = process.env.NEXT_PUBLIC_API_URL_PREVIEW || process.env.NEXT_PUBLIC_API_URL || "";
// In the browser, calls go through this site's /bot proxy (see next.config.mjs).
export const CLIENT_API = API ? "/bot" : "";

export interface TransferView {
  code: string;
  kind?: "send" | "topup"; // topup: money added to the person's own StarSends balance
  amountUsd: number;
  currency: string;
  quotedRate: number | null;
  status: "awaiting_payment" | "funded" | "claimed" | "delivered" | "refunded" | "cancelled" | "added";
  fromMasked: string;
  toMasked: string;
  contractId: string | null;
  contractTransferId: number | null;
  txHashes: { label: string; hash: string }[];
  deadline: number | null;
  partnerFeeUsd: number | null;
  feeCoveredUsd?: number | null;
  declined?: boolean;
  autoPayout?: boolean;
  payout: { method: "keep" | "bank" | "wallet"; provider: string | null; ref: string | null; wallet?: string | null } | null;
  paidFromWallet?: string | null;
  error: string | null;
  paying?: "card" | null;
  approved?: boolean; // approved with Face ID or a fingerprint (passkey)
}

export async function getTransfer(code: string): Promise<TransferView | null> {
  if (!API) return null;
  try {
    const r = await fetch(`${API}/api/transfers/${encodeURIComponent(code)}`, { cache: "no-store" });
    return r.ok ? ((await r.json()) as TransferView) : null;
  } catch {
    return null;
  }
}

// A rate reads best with 2 decimals when it is small (19.93 MXN), none when large (1,515 NGN).
export const rateText = (rate: number, c: string) => c === "USD" ? "paid in US dollars, no exchange" : `1 USD = ${new Intl.NumberFormat("en", { maximumFractionDigits: rate < 100 ? 2 : 0 }).format(rate)} ${c}`;
export const money = (n: number) => `$${n.toFixed(2)}`;
export const local = (n: number, c: string) => (c === "USD" ? `$${n.toFixed(2)}` : `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${c}`);
export const statusText: Record<TransferView["status"], string> = {
  awaiting_payment: "Waiting for payment",
  funded: "Paid and held safely",
  claimed: "Being paid out",
  delivered: "Delivered",
  refunded: "Refunded to the sender",
  cancelled: "Cancelled",
  added: "Added to your balance",
};

// Payout countries (same list as the bot's currencies.ts).
// Ecuador and El Salvador use the US dollar, so their receivers get dollars with no exchange.
export const COUNTRIES = [
  { iso: "NG", code: "NGN", country: "Nigeria", flag: "🇳🇬" },
  { iso: "MX", code: "MXN", country: "Mexico", flag: "🇲🇽" },
  { iso: "CO", code: "COP", country: "Colombia", flag: "🇨🇴" },
  { iso: "AR", code: "ARS", country: "Argentina", flag: "🇦🇷" },
  { iso: "BR", code: "BRL", country: "Brazil", flag: "🇧🇷" },
  { iso: "EC", code: "USD", country: "Ecuador", flag: "🇪🇨" },
  { iso: "SV", code: "USD", country: "El Salvador", flag: "🇸🇻" },
] as const;

/** An error from the bot is a string; one from the hosting in between can be an object. Either way, words to show. */
export function errText(e: unknown): string | undefined {
  if (!e) return undefined;
  if (typeof e === "string") return e;
  const m = (e as { message?: unknown }).message;
  return typeof m === "string" ? m : "Something went wrong. Try again.";
}
