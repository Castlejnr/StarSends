import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";

// A deliberately small store: one JSON file on the server's disk (a Railway
// volume), or memory for tests. Written whole on each change; fine for a demo,
// a real launch would move this to Postgres.

export interface User {
  phone: string; // digits only, with country code
  publicKey: string; // Stellar G... address
  phraseEnc: string | null; // encrypted 12-word phrase; null once the user takes full control
  selfCustody: boolean;
  createdAt: number;
  username?: string; // WhatsApp username, lower case, no @ (only when the user has set one)
  bsuid?: string; // WhatsApp business-scoped user id, e.g. "NG.1234..."
  shareAddress?: boolean; // answers Stellar federation lookups for <phone or username>*<our domain>
  paymentsCursor?: string; // last Horizon payment seen, for "money arrived from a Stellar wallet"
  lastMessageAt?: number; // when they last wrote to StarSends (WhatsApp lets a business answer freely for 24 hours)
  defaultPayout?: Payout | null; // where money sent to them goes on its own; unset means "ask me each time"
  names?: Record<string, string>; // the sender's own names for people they share as contacts (receiver id -> name)
  pick?: { to: string; at: number; currency?: string } | null; // the person they just picked, waiting for an amount
  autoTopup?: { below: number; add: number } | null;
  passkeys?: { id: string; publicKey: string; counter: number; transports?: string[] }[]; // Face ID / fingerprint approval for sends
  approveSends?: boolean; // every send from the balance needs their passkey first // when the balance drops below `below`, add `add` from their saved card (simulated on testnet)
}

export type Payout = { method: "keep" | "bank" | "wallet"; ref?: string; account?: string; provider?: string; name?: string; memo?: string };

export type TransferStatus = "awaiting_payment" | "funded" | "claimed" | "delivered" | "refunded" | "cancelled" | "added";

export interface PendingTransfer {
  code: string; // claim code shared with the receiver
  kind?: "send" | "topup"; // topup: money added to the sender's own StarSends balance, never locked in the contract
  auto?: boolean; // a top-up made on its own because the balance ran low
  approved?: boolean; // the sender approved it with Face ID or a fingerprint (passkey)
  fromPhone: string;
  toPhone: string; // phone digits, "u:<BSUID>" for a WhatsApp user without a visible number, or "@username" until that user claims
  toName?: string | null; // "@username" when the sender used one
  fromName?: string | null;
  amountUsd: number;
  currency: string;
  quotedRate: number | null; // local units per 1 USD
  contractTransferId: number | null;
  status: TransferStatus;
  txHashes: string[]; // "Label|hash"
  createdAt: number;
  depositId?: string | null; // card or bank payment at the payment partner (SEP-24)
  depositAt?: number | null; // when that card payment started (ms)
  linkSince?: number | null; // when the Stellar pay link (SEP-7) was first opened (ms)
  backupPaid?: boolean; // StarSends' test stand-in paid because the test card partner failed
  deadline?: number | null; // unix seconds; after this the contract refunds
  payout?: Payout | null;
  autoPayout?: boolean; // went to the receiver's usual place on its own
  paidFrom?: string | null; // Stellar account that paid, when paid from a Stellar wallet
  error?: string | null;
  partnerFeeUsd?: number | null; // kept by the card/bank payment partner
  feeCoveredUsd?: number | null; // the partner fee StarSends paid for the sender (small card sends)
  deliverTries?: number; // failed payout tries, picked up again by tick()
  declined?: boolean; // the receiver sent it back
}

export interface Store {
  getUser(phone: string): Promise<User | null>;
  userByUsername(name: string): Promise<User | null>;
  allUsers(): Promise<User[]>;
  putUser(u: User): Promise<void>;
  deleteUser(phone: string): Promise<void>;
  getTransfer(code: string): Promise<PendingTransfer | null>;
  putTransfer(t: PendingTransfer): Promise<void>;
  transfersFor(phone: string): Promise<PendingTransfer[]>;
  allTransfers(): Promise<PendingTransfer[]>;
  getMeta<T>(key: string): Promise<T | null>;
  putMeta<T>(key: string, value: T): Promise<void>;
}

export class FileStore implements Store {
  private users = new Map<string, User>();
  private transfers = new Map<string, PendingTransfer>();
  private meta: Record<string, unknown> = {};
  constructor(private path: string | null = null) {
    if (path && existsSync(path)) {
      const raw = JSON.parse(readFileSync(path, "utf8"));
      for (const u of raw.users ?? []) this.users.set(u.phone, u);
      for (const t of raw.transfers ?? []) this.transfers.set(t.code, t);
      this.meta = raw.meta ?? {};
    }
  }
  private flush() {
    if (!this.path) return;
    writeFileSync(`${this.path}.tmp`, JSON.stringify({ users: [...this.users.values()], transfers: [...this.transfers.values()], meta: this.meta }, null, 2));
    renameSync(`${this.path}.tmp`, this.path);
  }
  async getUser(phone: string) { return this.users.get(phone) ?? null; }
  async putUser(u: User) { this.users.set(u.phone, u); this.flush(); }
  async deleteUser(phone: string) { this.users.delete(phone); this.flush(); }
  async userByUsername(name: string) {
    const n = name.replace(/^@/, "").toLowerCase();
    return [...this.users.values()].find((u) => u.username === n) ?? null;
  }
  async allUsers() { return [...this.users.values()]; }
  async getTransfer(code: string) { return this.transfers.get(code) ?? null; }
  async putTransfer(t: PendingTransfer) { this.transfers.set(t.code, t); this.flush(); }
  async allTransfers() { return [...this.transfers.values()]; }
  async getMeta<T>(key: string) { return (this.meta[key] as T) ?? null; }
  async putMeta<T>(key: string, value: T) { this.meta[key] = value; this.flush(); }
  async transfersFor(phone: string) {
    return [...this.transfers.values()].filter((t) => t.fromPhone === phone || t.toPhone === phone).sort((a, b) => b.createdAt - a.createdAt);
  }
}
