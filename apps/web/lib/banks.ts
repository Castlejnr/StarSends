// Banks and mobile money providers a receiver can collect to, per currency, and what their account number looks like.
export const BANKS: Record<string, { banks: string[]; label: string; hint: string; digits?: number; alias?: boolean }> = {
  NGN: { label: "Account number", hint: "10-digit account number", digits: 10,
    banks: ["Access Bank", "Ecobank", "Fidelity Bank", "First Bank", "FCMB", "GTBank", "Kuda", "Moniepoint", "OPay", "PalmPay", "Stanbic IBTC", "Sterling Bank", "UBA", "Union Bank", "Wema Bank", "Zenith Bank"] },
  MXN: { label: "CLABE", hint: "18 digits. The bank fills in by itself", digits: 18,
    banks: ["BBVA México", "Banamex", "Banorte", "Santander", "Nu México", "Mercado Pago"] },
  BRL: { label: "Pix key", hint: "CPF, phone, email or random key", alias: true,
    banks: ["Nubank", "Itaú", "Bradesco", "Banco do Brasil", "Caixa", "Inter", "Mercado Pago", "PicPay"] },
  COP: { label: "Account or Nequi number", hint: "Account number, or the phone number for Nequi or Daviplata",
    banks: ["Bancolombia", "Davivienda", "Banco de Bogotá", "BBVA Colombia", "Nequi", "Daviplata"] },
  ARS: { label: "CBU, CVU or alias", hint: "22 digits, or your alias", digits: 22, alias: true,
    banks: ["Banco Nación", "Galicia", "Santander", "BBVA", "Macro", "Mercado Pago", "Ualá", "Brubank"] },
  USD: { label: "Account number", hint: "Your account number",
    banks: ["Banco Pichincha", "Produbanco", "Banco Guayaquil", "Banco Agrícola", "Banco Cuscatlán", "Davivienda"] },
};
export const CLABE_BANKS: Record<string, string> = { "002": "Banamex", "012": "BBVA México", "014": "Santander", "072": "Banorte", "638": "Nu México", "722": "Mercado Pago" };

/** Whether the number is complete enough to check its name. */
export function readyToCheck(currency: string, account: string): boolean {
  const b = BANKS[currency] ?? BANKS.USD;
  const raw = account.trim();
  if (b.alias && /[a-z@.]/i.test(raw)) return raw.length >= 5;
  const d = raw.replace(/\D/g, "");
  return b.digits ? d.length === b.digits : d.length >= 6;
}
