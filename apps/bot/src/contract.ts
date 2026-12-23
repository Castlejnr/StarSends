import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

/** Calls the StarSends guarantee contract. Each call returns its result and transaction hash. */
export class GuaranteeClient {
  private server: rpc.Server;
  constructor(rpcUrl: string, private contractId: string) {
    this.server = new rpc.Server(rpcUrl);
  }

  private async invoke(signer: Keypair, method: string, args: xdr.ScVal[]): Promise<{ result: unknown; hash: string }> {
    const source = await this.server.getAccount(signer.publicKey());
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(new Contract(this.contractId).call(method, ...args))
      .setTimeout(60)
      .build();
    const prepared = await this.server.prepareTransaction(tx);
    prepared.sign(signer);
    const sent = await this.server.sendTransaction(prepared);
    if (sent.status === "ERROR") throw new Error(`${method} rejected: ${JSON.stringify(sent.errorResult)}`);
    for (let i = 0; i < 30; i++) {
      const got = await this.server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return { result: got.returnValue ? scValToNative(got.returnValue) : null, hash: sent.hash };
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) throw new Error(`${method} failed on chain: ${sent.hash}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`${method} not confirmed in time: ${sent.hash}`);
  }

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
    const { result, hash } = await this.invoke(p.funder, "create", [
      new Address(p.funder.publicKey()).toScVal(),
      new Address(p.refundTo).toScVal(),
      new Address(p.partner).toScVal(),
      nativeToScVal(p.amountStroops, { type: "i128" }),
      nativeToScVal(p.currency, { type: "symbol" }),
      nativeToScVal(p.rateScaled, { type: "i128" }),
      nativeToScVal(p.receiverHash, { type: "bytes" }),
      nativeToScVal(p.ttlSecs, { type: "u64" }),
    ]);
    return { id: Number(result as bigint), hash };
  }

  accept(partner: Keypair, id: number) {
    return this.invoke(partner, "accept", [nativeToScVal(id, { type: "u64" })]);
  }

  confirm(partner: Keypair, id: number, proof: Buffer) {
    return this.invoke(partner, "confirm", [nativeToScVal(id, { type: "u64" }), nativeToScVal(proof, { type: "bytes" })]);
  }

  refund(anyone: Keypair, id: number) {
    return this.invoke(anyone, "refund", [nativeToScVal(id, { type: "u64" })]);
  }
}
