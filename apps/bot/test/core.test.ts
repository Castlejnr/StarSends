import { describe, expect, it } from "vitest";
import { parse } from "../src/commands.js";
import { decrypt, encrypt, normalisePhone, receiverHash } from "../src/crypto.js";
import { keypairFromPhrase, newPhrase } from "../src/wallet.js";
import { incomingMessages, validSignature } from "../src/whatsapp.js";
import { createHmac } from "node:crypto";

describe("commands", () => {
  it("reads a send", () => {
    expect(parse("send 50 to +234 801 234 5678")).toEqual({ kind: "send", amount: 50, to: "+234 801 234 5678" });
    expect(parse("Send $12.50 to 2348012345678")).toEqual({ kind: "send", amount: 12.5, to: "2348012345678" });
    expect(parse("pay 5 dollars to +1 (415) 555-0100")).toMatchObject({ kind: "send", amount: 5 });
  });
  it("reads claims and menu words", () => {
    expect(parse("claim ab12cd34")).toEqual({ kind: "claim", code: "AB12CD34" });
    expect(parse("hi")).toEqual({ kind: "help" });
    expect(parse("balance")).toEqual({ kind: "balance" });
    expect(parse("send 0 to +2348012345678").kind).toBe("unknown");
  });
});

describe("crypto", () => {
  const key = "11".repeat(32);
  it("round-trips encryption", () => {
    const blob = encrypt("hello stars", key);
    expect(blob).not.toContain("hello");
    expect(decrypt(blob, key)).toBe("hello stars");
  });
  it("normalises phone numbers", () => {
    expect(normalisePhone("+234 (801) 234-5678")).toBe("2348012345678");
    expect(normalisePhone("12")).toBeNull();
  });
  it("hashes receivers so no phone goes on chain", () => {
    const h = receiverHash("2348012345678", "salt");
    expect(h.length).toBe(32);
    expect(h.equals(receiverHash("2348012345678", "other"))).toBe(false);
  });
});

describe("wallet (SEP-5)", () => {
  it("matches the SEP-5 test vector", () => {
    const kp = keypairFromPhrase("illness spike retreat truth genius clock brain pass fit cave bargain toe");
    expect(kp.publicKey()).toBe("GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6");
  });
  it("makes 12-word phrases", () => {
    expect(newPhrase().split(" ")).toHaveLength(12);
  });
});

describe("whatsapp webhook", () => {
  it("checks Meta's signature", () => {
    const body = '{"a":1}';
    const sig = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
    expect(validSignature(body, sig, "secret")).toBe(true);
    expect(validSignature(body, sig, "wrong")).toBe(false);
    expect(validSignature(body, undefined, "secret")).toBe(false);
  });
  it("pulls text and button replies out of a payload", () => {
    const payload = {
      entry: [{ changes: [{ value: { messages: [
        { from: "2348012345678", id: "m1", type: "text", text: { body: "hi" } },
        { from: "2348012345678", id: "m2", type: "interactive", interactive: { button_reply: { id: "balance" } } },
      ] } }] }],
    };
    expect(incomingMessages(payload).map((m) => m.text)).toEqual(["hi", "balance"]);
  });
});

import { isSimPhone } from "../src/whatsapp.js";
describe("pay, cancel and the demo numbers", () => {
  it("reads pay and cancel codes", () => {
    expect(parse("pay ab23cd45")).toEqual({ kind: "pay", code: "AB23CD45" });
    expect(parse("cancel AB23CD45")).toEqual({ kind: "cancel", code: "AB23CD45" });
    expect(parse("decline ab23cd45")).toEqual({ kind: "decline", code: "AB23CD45" });
    expect(parse("pay 20 to +2348012345678")).toMatchObject({ kind: "send", amount: 20 });
  });
  it("only treats fictional 555-01xx numbers as demo numbers", () => {
    expect(isSimPhone("12025550101")).toBe(true);
    expect(isSimPhone("12025550199")).toBe(true);
    expect(isSimPhone("12025550200")).toBe(false);
    expect(isSimPhone("2348012345678")).toBe(false);
  });
});

import { currencyFor, CURRENCIES } from "../src/currencies.js";
describe("payout countries", () => {
  it("reads an optional currency after the number", () => {
    expect(parse("send 5 to +13165550155 mxn")).toEqual({ kind: "send", amount: 5, to: "+13165550155", currency: "MXN" });
    expect(parse("send 5 to +13165550155 in COP")).toMatchObject({ currency: "COP" });
    expect(parse("send 5 to +2348012345678")).toEqual({ kind: "send", amount: 5, to: "+2348012345678" });
  });
  it("picks the money from the named currency, then the country code", () => {
    expect(currencyFor("5215512345678", undefined, "NGN")).toBe("MXN");
    expect(currencyFor("573001234567", undefined, "NGN")).toBe("COP");
    expect(currencyFor("5491112345678", undefined, "NGN")).toBe("ARS");
    expect(currencyFor("2348012345678", undefined, "NGN")).toBe("NGN");
    expect(currencyFor("13165550155", undefined, "NGN")).toBe("NGN");
    expect(currencyFor("13165550155", "ars", "NGN")).toBe("ARS");
  });
  it("prices are about right (USD per unit, 14 decimals)", () => {
    const perUsd = Object.fromEntries(CURRENCIES.map((c) => [c.code, Math.round(1e14 / Number(c.mockPrice))]));
    expect(perUsd).toEqual({ NGN: 1515, MXN: 20, COP: 3480, ARS: 1629 });
  });
});
