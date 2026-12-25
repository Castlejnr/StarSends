// The web pages talk to the StarSends bot server. Its address is set in the
// Vercel project as NEXT_PUBLIC_API_URL once the server is hosted.
// Previews talk to a separate test bot (set only for preview builds), production to the live one.
export const API = process.env.NEXT_PUBLIC_API_URL_PREVIEW || process.env.NEXT_PUBLIC_API_URL || "";
// In the browser, calls go through this site's /bot proxy (see next.config.mjs).
export const CLIENT_API = API ? "/bot" : "";

export interface TransferView {
  code: string;
  amountUsd: number;
  currency: string;
  quotedRate: number | null;
  status: "awaiting_payment" | "funded" | "claimed" | "delivered" | "refunded" | "cancelled";
  fromMasked: string;
  toMasked: string;
  contractId: string | null;
  contractTransferId: number | null;
  txHashes: { label: string; hash: string }[];
  deadline: number | null;
  partnerFeeUsd: number | null;
  declined?: boolean;
  payout: { method: "keep" | "bank" | "wallet"; provider: string | null; ref: string | null; wallet?: string | null } | null;
  paidFromWallet?: string | null;
  error: string | null;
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
export const rateText = (rate: number, c: string) => `1 USD = ${new Intl.NumberFormat("en", { maximumFractionDigits: rate < 100 ? 2 : 0 }).format(rate)} ${c}`;
export const money = (n: number) => `$${n.toFixed(2)}`;
export const local = (n: number, c: string) => `${new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n)} ${c}`;
export const statusText: Record<TransferView["status"], string> = {
  awaiting_payment: "Waiting for payment",
  funded: "Paid and held safely",
  claimed: "Being paid out",
  delivered: "Delivered",
  refunded: "Refunded to the sender",
  cancelled: "Cancelled",
};

// Payout countries (same list as the bot's currencies.ts).
export const COUNTRIES = [
  { code: "NGN", country: "Nigeria", flag: "🇳🇬" },
  { code: "MXN", country: "Mexico", flag: "🇲🇽" },
  { code: "COP", country: "Colombia", flag: "🇨🇴" },
  { code: "ARS", country: "Argentina", flag: "🇦🇷" },
] as const;
