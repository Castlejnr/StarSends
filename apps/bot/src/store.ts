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
}

export type TransferStatus = "awaiting_payment" | "funded" | "claimed" | "delivered" | "refunded" | "cancelled";

export interface PendingTransfer {
  code: string; // claim code shared with the receiver
  fromPhone: string;
  toPhone: string;
  amountUsd: number;
  currency: string;
  quotedRate: number | null; // local units per 1 USD
  contractTransferId: number | null;
  status: TransferStatus;
  txHashes: string[]; // "Label|hash"
  createdAt: number;
  depositId?: string | null; // card or bank payment at the payment partner (SEP-24)
  deadline?: number | null; // unix seconds; after this the contract refunds
  payout?: { method: "keep" | "bank"; ref?: string; account?: string; provider?: string; name?: string } | null;
  error?: string | null;
  partnerFeeUsd?: number | null; // kept by the card/bank payment partner
  declined?: boolean; // the receiver sent it back
}

export interface Store {
  getUser(phone: string): Promise<User | null>;
  putUser(u: User): Promise<void>;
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
  async getTransfer(code: string) { return this.transfers.get(code) ?? null; }
  async putTransfer(t: PendingTransfer) { this.transfers.set(t.code, t); this.flush(); }
  async allTransfers() { return [...this.transfers.values()]; }
  async getMeta<T>(key: string) { return (this.meta[key] as T) ?? null; }
  async putMeta<T>(key: string, value: T) { this.meta[key] = value; this.flush(); }
  async transfersFor(phone: string) {
    return [...this.transfers.values()].filter((t) => t.fromPhone === phone || t.toPhone === phone).sort((a, b) => b.createdAt - a.createdAt);
  }
}
