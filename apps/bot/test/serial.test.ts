import { describe, expect, it } from "vitest";
import { serial } from "../src/serial.js";
import { resultCode } from "../src/contract.js";
import { xdr } from "@stellar/stellar-sdk";

describe("one signer at a time", () => {
  it("runs work for the same signer in order, never overlapping", async () => {
    const seen: string[] = [];
    let running = 0, most = 0;
    const job = (name: string, ms: number) => serial("GPARTNER", async () => {
      running++; most = Math.max(most, running); seen.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, ms));
      seen.push(`end ${name}`); running--; return name;
    });
    const got = await Promise.all([job("a", 30), job("b", 5), job("c", 1)]);
    expect(got).toEqual(["a", "b", "c"]);
    expect(most).toBe(1);
    expect(seen).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("keeps going after a failed job, and lets other signers run at the same time", async () => {
    const fail = serial("GX", async () => { throw new Error("rejected"); });
    const next = serial("GX", async () => "next");
    await expect(fail).rejects.toThrow("rejected");
    await expect(next).resolves.toBe("next");
    let now = 0, most = 0;
    await Promise.all(["GA", "GB"].map((k) => serial(k, async () => { now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 10)); now--; })));
    expect(most).toBe(2);
  });

  it("reads the result code of a rejected transaction", () => {
    const tr = new xdr.TransactionResult({ feeCharged: xdr.Int64.fromString("100"), result: xdr.TransactionResultResult.txBadSeq(), ext: xdr.TransactionResultExt.v0() } as any);
    expect(resultCode(tr)).toBe("txBadSeq");
    expect(resultCode(undefined)).toBeUndefined();
  });
});
