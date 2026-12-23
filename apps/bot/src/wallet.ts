import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { HDKey } from "micro-key-producer/slip10.js";
import { Keypair } from "@stellar/stellar-sdk";

// SEP-5: Stellar keys from a BIP-39 phrase, path m/44'/148'/account'.
// Using the standard means a user can import their phrase into Freighter,
// LOBSTR or any SEP-5 wallet and see the same account.

export function newPhrase(): string {
  return generateMnemonic(wordlist, 128); // 12 words
}

export function keypairFromPhrase(phrase: string, account = 0): Keypair {
  if (!validateMnemonic(phrase, wordlist)) throw new Error("invalid recovery phrase");
  const seed = mnemonicToSeedSync(phrase);
  const node = HDKey.fromMasterSeed(seed).derive(`m/44'/148'/${account}'`);
  return Keypair.fromRawEd25519Seed(Buffer.from(node.privateKey));
}
