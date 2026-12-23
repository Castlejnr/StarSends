import { readFileSync, writeFileSync, existsSync } from "node:fs";

// A deliberately small store. On the server this is backed by Postgres
// (DATABASE_URL); for local runs and tests it is a JSON file or memory.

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
  txHashes: string[];
  createdAt: number;
}

export interface Store {
  getUser(phone: string): Promise<User | null>;
  putUser(u: User): Promise<void>;
  getTransfer(code: string): Promise<PendingTransfer | null>;
  putTransfer(t: PendingTransfer): Promise<void>;
  transfersFor(phone: string): Promise<PendingTransfer[]>;
}

export class FileStore implements Store {
  private users = new Map<string, User>();
  private transfers = new Map<string, PendingTransfer>();
  constructor(private path: string | null = null) {
    if (path && existsSync(path)) {
      const raw = JSON.parse(readFileSync(path, "utf8"));
      for (const u of raw.users ?? []) this.users.set(u.phone, u);
      for (const t of raw.transfers ?? []) this.transfers.set(t.code, t);
    }
  }
  private flush() {
    if (!this.path) return;
    writeFileSync(this.path, JSON.stringify({ users: [...this.users.values()], transfers: [...this.transfers.values()] }, null, 2));
  }
  async getUser(phone: string) { return this.users.get(phone) ?? null; }
  async putUser(u: User) { this.users.set(u.phone, u); this.flush(); }
  async getTransfer(code: string) { return this.transfers.get(code) ?? null; }
  async putTransfer(t: PendingTransfer) { this.transfers.set(t.code, t); this.flush(); }
  async transfersFor(phone: string) {
    return [...this.transfers.values()].filter((t) => t.fromPhone === phone || t.toPhone === phone).sort((a, b) => b.createdAt - a.createdAt);
  }
}
