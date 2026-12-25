import {
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { randomBytes } from "node:crypto";
import { serial } from "./serial.js";

/** The result code of a rejected transaction, like txBadSeq. */
export function resultCode(er: unknown): string | undefined {
  const r: any = er;
  const rr = typeof r?.result === "function" ? r.result() : r?.result;
  if (typeof rr?.type === "string") return rr.type; // newer SDK: { type: "txBadSeq" }
  return typeof rr?.switch === "function" ? rr.switch()?.name : rr?.switch?.name;
}

export const RATE_SCALE = 10_000_000n;
export const STROOPS = 10_000_000; // 7 decimals, like every Stellar asset

/** Builds, simulates, signs, sends and waits for one Soroban operation. */
export class Soroban {
  readonly server: rpc.Server;
  constructor(rpcUrl: string) {
    this.server = new rpc.Server(rpcUrl);
  }

  /** One signer's transactions go one at a time, so two never share a sequence number. */
  submit(signer: Keypair, op: xdr.Operation, label = "tx"): Promise<{ result: unknown; hash: string }> {
    return serial(signer.publicKey(), () => this.submitNow(signer, op, label));
  }

  private async submitNow(signer: Keypair, op: xdr.Operation, label: string, attempt = 0): Promise<{ result: unknown; hash: string }> {
    const source = await this.server.getAccount(signer.publicKey());
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(op)
      .setTimeout(60)
      .build();
    const prepared = (await this.server.prepareTransaction(tx)) as Transaction;
    prepared.sign(signer);
    const sent = await this.server.sendTransaction(prepared);
    if ((sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") && attempt < 2) {
      // A sequence number taken by another process, or a busy node: wait a moment and build it again.
      const bad = sent.status === "TRY_AGAIN_LATER" || resultCode(sent.errorResult) === "txBadSeq";
      if (bad) { await new Promise((r) => setTimeout(r, 1500)); return this.submitNow(signer, op, label, attempt + 1); }
    }
    if (sent.status === "ERROR") throw new Error(`${label} rejected: ${JSON.stringify(sent.errorResult?.toXDR("base64"))}`);
    if (sent.status === "TRY_AGAIN_LATER") throw new Error(`${label} not accepted by the network, try again`);
    for (let i = 0; i < 40; i++) {
      const got = await this.server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return { result: got.returnValue ? scValToNative(got.returnValue) : null, hash: sent.hash };
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error(`${label} failed on chain: ${sent.hash}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`${label} not confirmed in time: ${sent.hash}`);
  }

  /** Read-only call: simulated, never sent. */
  async view(readAs: string, contractId: string, method: string, args: xdr.ScVal[] = []): Promise<unknown> {
    const source = await this.server.getAccount(readAs);
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(new Contract(contractId).call(method, ...args))
      .setTimeout(30)
      .build();
    const sim = await this.server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`${method} simulation failed`);
    return scValToNative(sim.result.retval);
  }

  call(signer: Keypair, contractId: string, method: string, args: xdr.ScVal[]) {
    return this.submit(signer, new Contract(contractId).call(method, ...args), method);
  }

  /** Uploads wasm (if new) and deploys an instance with constructor args. Returns the contract id. */
  async deploy(signer: Keypair, wasm: Buffer, args: xdr.ScVal[], label: string): Promise<{ id: string; hash: string }> {
    const up = await this.submit(signer, Operation.uploadContractWasm({ wasm }), `upload ${label}`);
    const wasmHash = Buffer.from(up.result as Uint8Array);
    const dep = await this.submit(
      signer,
      Operation.createCustomContract({
        address: new Address(signer.publicKey()),
        wasmHash,
        constructorArgs: args,
        salt: randomBytes(32),
      }),
      `deploy ${label}`,
    );
    return { id: String(dep.result), hash: dep.hash };
  }

  /** Makes sure the Stellar Asset Contract for a classic asset exists. Returns its id. */
  async ensureAssetContract(signer: Keypair, asset: Asset): Promise<string> {
    const id = asset.contractId(Networks.TESTNET);
    try {
      await this.submit(signer, Operation.createStellarAssetContract({ asset }), "asset contract");
    } catch {
      // Already deployed (the usual case for testnet USDC).
    }
    return id;
  }
}

const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const sym = (s: string) => nativeToScVal(s, { type: "symbol" });
const addr = (a: string) => new Address(a).toScVal();
const bytes = (b: Buffer) => nativeToScVal(b, { type: "bytes" });

/** The StarSends guarantee contract. */
export class GuaranteeClient {
  constructor(private s: Soroban, readonly contractId: string, private readAs: string) {}

  /** Locks the sender's dollars. Returns the contract's transfer id. */
  async create(p: {
    funder: Keypair;
    refundTo: string;
    partner: string;
    amountStroops: bigint;
    currency: string;
    rateScaled: bigint;
    receiverHash: Buffer;
    ttlSecs: number;
  }) {
    const { result, hash } = await this.s.call(p.funder, this.contractId, "create", [
      addr(p.funder.publicKey()),
      addr(p.refundTo),
      addr(p.partner),
      i128(p.amountStroops),
      sym(p.currency),
      i128(p.rateScaled),
      bytes(p.receiverHash),
      u64(p.ttlSecs),
    ]);
    return { id: Number(result as bigint), hash };
  }

  accept(partner: Keypair, id: number) {
    return this.s.call(partner, this.contractId, "accept", [u64(id)]);
  }
  confirm(partner: Keypair, id: number, proof: Buffer) {
    return this.s.call(partner, this.contractId, "confirm", [u64(id), bytes(proof)]);
  }
  refund(anyone: Keypair, id: number) {
    return this.s.call(anyone, this.contractId, "refund", [u64(id)]);
  }
  cancel(funder: Keypair, id: number) {
    return this.s.call(funder, this.contractId, "cancel", [u64(id)]);
  }
  addPartner(admin: Keypair, partner: string, currency: string) {
    return this.s.call(admin, this.contractId, "add_partner", [addr(partner), sym(currency)]);
  }
  async get(id: number): Promise<any> {
    return this.s.view(this.readAs, this.contractId, "get", [u64(id)]);
  }
  async partnerCurrency(partner: string): Promise<string | null> {
    const r = await this.s.view(this.readAs, this.contractId, "partner_currency", [addr(partner)]);
    return (r as string | undefined) ?? null;
  }
  async oracleRate(currency: string): Promise<bigint> {
    return BigInt(await this.s.view(this.readAs, this.contractId, "oracle_rate", [sym(currency)]) as bigint);
  }
}

export const args = { u64, i128, sym, addr, bytes };
