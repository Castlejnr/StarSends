import { Keypair, Networks, TransactionBuilder, WebAuth } from "@stellar/stellar-sdk";

/**
 * Stellar's test anchor (testanchor.stellar.org) stands in for the licensed
 * payment partners: card or bank in (SEP-24), bank or mobile money out (SEP-31).
 * On testnet it approves instantly and no real money moves.
 */
export const TEST_ANCHOR = {
  home: "testanchor.stellar.org",
  auth: "https://testanchor.stellar.org/auth",
  sep24: "https://testanchor.stellar.org/sep24",
  sep31: "https://testanchor.stellar.org/sep31",
  sep12: "https://testanchor.stellar.org/sep12",
  sep38: "https://testanchor.stellar.org/sep38",
  signingKey: "GCHLHDBOKG2JWMJQBTLSL5XG6NO7ESXI2TAQKZXCXWXB5WI2X6W233PR",
  // The anchor's USDC (Circle's testnet issuer), from its stellar.toml.
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
};

/** SEP-10: proves to the anchor that we control `kp`, returns a JWT. */
export async function sep10(kp: Keypair): Promise<string> {
  const r = await fetch(`${TEST_ANCHOR.auth}?account=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`SEP-10 challenge failed: ${r.status}`);
  const { transaction, network_passphrase } = (await r.json()) as { transaction: string; network_passphrase: string };
  if (network_passphrase !== Networks.TESTNET) throw new Error("anchor is not on testnet");
  // Checks the challenge really comes from the anchor's signing key before we sign it.
  WebAuth.readChallengeTx(transaction, TEST_ANCHOR.signingKey, Networks.TESTNET, TEST_ANCHOR.home, TEST_ANCHOR.home);
  const tx = TransactionBuilder.fromXDR(transaction, Networks.TESTNET);
  tx.sign(kp);
  const t = await fetch(TEST_ANCHOR.auth, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transaction: tx.toXDR() }),
  });
  if (!t.ok) throw new Error(`SEP-10 token failed: ${t.status}`);
  return ((await t.json()) as { token: string }).token;
}

/** SEP-24: starts a card or bank deposit of USDC into `kp`'s account. Returns the anchor's page to open. */
export async function startDeposit(kp: Keypair, amountUsd: number, who?: { first: string; last: string; email: string }): Promise<{ id: string; url: string }> {
  const jwt = await sep10(kp);
  // SEP-9 fields prefill the partner's form, so the sender doesn't type what StarSends already knows.
  const kyc = who ? { first_name: who.first, last_name: who.last, email_address: who.email } : {};
  const body = JSON.stringify({ asset_code: "USDC", account: kp.publicKey(), amount: amountUsd.toFixed(2), lang: "en", ...kyc });
  const r = await fetch(`${TEST_ANCHOR.sep24}/transactions/deposit/interactive`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body,
  });
  if (!r.ok) throw new Error(`SEP-24 deposit failed: ${r.status} ${await r.text()}`);
  const d = (await r.json()) as { id: string; url: string };
  return d;
}

/** SEP-24: current state of a deposit. "completed" means the USDC has arrived. */
export async function depositStatus(kp: Keypair, id: string): Promise<{ status: string; stellar_transaction_id?: string; amount_in?: string; amount_out?: string; amount_fee?: string }> {
  const jwt = await sep10(kp);
  const r = await fetch(`${TEST_ANCHOR.sep24}/transaction?id=${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (!r.ok) throw new Error(`SEP-24 status failed: ${r.status}`);
  return ((await r.json()) as { transaction: { status: string; stellar_transaction_id?: string; amount_in?: string; amount_out?: string; amount_fee?: string } }).transaction;
}
