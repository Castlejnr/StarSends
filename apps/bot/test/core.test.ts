import { describe, expect, it } from "vitest";
import { parse } from "../src/commands.js";
import { decrypt, encrypt, normalisePhone, receiverHash } from "../src/crypto.js";
import { keypairFromPhrase, newPhrase } from "../src/wallet.js";
import { incomingMessages, validSignature } from "../src/whatsapp.js";
import { createHmac } from "node:crypto";
import { Bot } from "../src/bot.js";
import { FileStore } from "../src/store.js";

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

import { currencyFor, CURRENCIES, PAYOUT_CODES } from "../src/currencies.js";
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
    expect(currencyFor("5511912345678", undefined, "NGN")).toBe("BRL");
    expect(currencyFor("593991234567", undefined, "NGN")).toBe("USD");
    expect(currencyFor("50370123456", undefined, "NGN")).toBe("USD");
    expect(currencyFor("u:EC.123", undefined, "NGN")).toBe("USD");
    expect(PAYOUT_CODES).toEqual(["NGN", "MXN", "COP", "ARS", "BRL", "USD"]);
  });
  it("prices are about right (USD per unit, 14 decimals)", () => {
    const perUsd = Object.fromEntries(CURRENCIES.map((c) => [c.code, Math.round(1e14 / Number(c.mockPrice))]));
    expect(perUsd).toEqual({ NGN: 1515, MXN: 20, COP: 3480, ARS: 1629, BRL: 6, USD: 1 });
  });
});

describe("WhatsApp usernames", () => {
  it("reads a send to a username, with or without a currency", () => {
    expect(parse("send 5 to @Ada.Demo")).toEqual({ kind: "send", amount: 5, to: "@ada.demo" });
    expect(parse("send 5 to @tunde_9 mxn")).toEqual({ kind: "send", amount: 5, to: "@tunde_9", currency: "MXN" });
    expect(parse("my address").kind).toBe("address");
    expect(parse("stellar address").kind).toBe("address");
  });
  it("reads Meta's username fields when the number is hidden", () => {
    const payload = { entry: [{ changes: [{ value: {
      contacts: [{ user_id: "NG.13491208655302741918", profile: { name: "Ada", username: "@Ada.Demo" } }],
      messages: [{ from_user_id: "NG.13491208655302741918", id: "m1", type: "text", text: { body: "hi" } }],
    } }] }] };
    expect(incomingMessages(payload)).toEqual([{ from: "u:NG.13491208655302741918", text: "hi", messageId: "m1", username: "ada.demo", bsuid: "NG.13491208655302741918" }]);
  });
  it("picks the payout country from a business-scoped id", () => {
    expect(currencyFor("u:MX.123", undefined, "NGN")).toBe("MXN");
    expect(currencyFor("@someone", undefined, "NGN")).toBe("NGN");
  });
  it("holds money for a username until its owner claims it", async () => {
    const store = new FileStore(null);
    const sent: { to: string; text: string }[] = [];
    const wa: any = { text: async (to: string, text: string) => sent.push({ to, text }), link: async (to: string, text: string) => sent.push({ to, text }), buttons: async () => undefined };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => 0, quote: async () => 20 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000" };
    const bot = new Bot(cfg, store, wa, ledger, "22".repeat(32));
    await bot.handle("2348012345678", "send 5 to @newfriend mxn");
    const [t] = await store.allTransfers();
    expect(t.toPhone).toBe("@newfriend");
    expect(t.currency).toBe("MXN");
    expect(sent[0].text).toContain("@newfriend hasn't used StarSends yet");
    t.status = "funded";
    await store.putTransfer(t);
    // Someone else can't collect it.
    await bot.handle("u:MX.999", `claim ${t.code}`, { username: "other" });
    expect((await store.getTransfer(t.code))!.toPhone).toBe("@newfriend");
    // The owner of the username can.
    await bot.handle("u:MX.111", `claim ${t.code}`, { username: "newfriend", bsuid: "MX.111" });
    expect((await store.getTransfer(t.code))!.toPhone).toBe("u:MX.111");
    expect(sent.at(-1)!.text).toContain("from +2348012345678");
    // Now known, a send by username goes straight to them.
    await bot.handle("2348012345678", "send 2 to @newfriend");
    const second = (await store.allTransfers()).find((x) => x.code !== t.code)!;
    expect(second.toPhone).toBe("u:MX.111");
  });
  it("answers Stellar federation names only for people who turned it on", async () => {
    const store = new FileStore(null);
    const cfg: any = { WEB_URL: "https://starsends.vercel.app" };
    const bot = new Bot(cfg, store, { text: async () => undefined } as any, { ensureAccount: async () => undefined } as any, "22".repeat(32));
    await bot.seen("2348012345678", "ada");
    const u = (await store.getUser("2348012345678"))!;
    expect(bot.stellarAddresses(u)).toEqual(["2348012345678*starsends.vercel.app", "ada*starsends.vercel.app"]);
  });
});

describe("telling the receiver, with no forwarding", () => {
  const setup = (template = "") => {
    const store = new FileStore(null);
    const sent: { kind: string; to: string; text: string; url?: string }[] = [];
    const wa: any = {
      text: async (to: string, text: string) => sent.push({ kind: "text", to, text }),
      link: async (to: string, text: string, _l: string, url: string) => sent.push({ kind: "link", to, text, url }),
      buttons: async (to: string, text: string) => sent.push({ kind: "buttons", to, text }),
      template: async (to: string, name: string, _lang: string, params: string[]) => sent.push({ kind: "template", to, text: `${name}:${params.join("|")}` }),
    };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => 0, quote: async () => 20 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000", WHATSAPP_TEMPLATE_MONEY: template, WHATSAPP_TEMPLATE_LANG: "en" };
    return { store, sent, bot: new Bot(cfg, store, wa, ledger, "22".repeat(32)) };
  };
  const fund = async (store: FileStore) => {
    const [t] = await store.allTransfers();
    t.status = "funded";
    await store.putTransfer(t);
    return t;
  };

  it("messages a receiver who wrote in the last day, so the sender does nothing", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348099990000", "hi");
    await bot.handle("2348012345678", "send 5 to +2348099990000");
    expect(sent.at(-1)!.text).toContain("I'll tell +2348099990000 on WhatsApp as soon as you pay");
    const t = await fund(store);
    expect(await bot.notifyReceiver(t)).toBe(true);
    expect(sent.at(-1)).toMatchObject({ kind: "link", to: "2348099990000" });
    expect(sent.at(-1)!.text).toContain("You've got $5.00 from +2348012345678");
  });

  it("uses the approved template after 24 hours, and gives the sender one tap without one", async () => {
    for (const tpl of ["money_waiting", ""]) {
      const { store, sent, bot } = setup(tpl);
      await bot.handle("2348099990000", "hi");
      const u = (await store.getUser("2348099990000"))!;
      await store.putUser({ ...u, lastMessageAt: Date.now() - 2 * 86400_000 });
      await bot.handle("2348012345678", "send 5 to +2348099990000");
      const t = await fund(store);
      expect(await bot.notifyReceiver(t)).toBe(tpl !== "");
      if (tpl) expect(sent.at(-1)!.text).toBe("money_waiting:$5.00|+2348012345678");
    }
  });

  it("gives a first-time receiver's sender one tap into their chat, note already written", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348012345678", "send 5 to +2348099990000");
    expect(sent.at(-1)!.text).toContain("you can tell them in one tap");
    const t = await fund(store);
    expect(await bot.notifyReceiver(t)).toBe(false);
    const link = bot.tellLink(t);
    expect(link.startsWith("https://wa.me/2348099990000?text=")).toBe(true);
    expect(decodeURIComponent(link.split("?text=")[1])).toContain(`claim%20${t.code}`);
  });

  it("shows money waiting when the receiver just says hi, by number or username", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348012345678", "send 5 to @newfriend");
    const t = await fund(store);
    await bot.handle("u:MX.111", "hi", { username: "newfriend", bsuid: "MX.111" });
    expect(sent.at(-1)).toMatchObject({ kind: "link", to: "u:MX.111" });
    expect(sent.at(-1)!.text).toContain("You've got $5.00");
    expect((await store.getTransfer(t.code))!.toPhone).toBe("u:MX.111");
    // Nothing waiting: the usual welcome.
    await bot.handle("2348077770000", "hi");
    expect(sent.at(-1)!.kind).toBe("buttons");
  });
});

describe("a usual place for money sent to you", () => {
  it("reads the commands", () => {
    expect(parse("my default")).toEqual({ kind: "default" });
    expect(parse("where does my money go?")).toEqual({ kind: "default" });
    expect(parse("default keep")).toEqual({ kind: "default", set: "keep" });
    expect(parse("default ask")).toEqual({ kind: "default", set: "ask" });
  });
  it("sets and clears it from the chat, and describes it in plain words", async () => {
    const store = new FileStore(null);
    const sent: { to: string; text: string }[] = [];
    const wa: any = { text: async (to: string, text: string) => sent.push({ to, text }), link: async () => undefined, buttons: async (to: string, text: string) => sent.push({ to, text }) };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => 0, quote: async () => 20 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000" };
    const bot = new Bot(cfg, store, wa, ledger, "22".repeat(32));
    await bot.handle("2348099990000", "my default");
    expect(sent.at(-1)!.text).toContain("money waits for you to choose");
    await bot.handle("2348099990000", "default keep");
    expect((await store.getUser("2348099990000"))!.defaultPayout).toEqual({ method: "keep" });
    await bot.handle("2348099990000", "my default");
    expect(sent.at(-1)!.text).toContain("your StarSends balance, as dollars");
    await bot.handle("2348099990000", "default ask");
    expect((await store.getUser("2348099990000"))!.defaultPayout).toBeNull();
    expect(bot.payoutLabel({ method: "bank", provider: "GTBank", account: "0123456789", name: "A" })).toBe("GTBank ••••6789");
    expect(bot.payoutLabel({ method: "wallet", account: "GBHHSKQHLAYOERGE3YUFU7FXFQRZD627NZDXE3N7J537ABMA4HRGEVQ3" })).toBe("your Stellar wallet GBHH…EVQ3");
  });
});

describe("starting a send without typing", () => {
  it("reads contacts, bare amounts, names and looser word orders", () => {
    expect(parse("[contact] +5511987654321 Ana")).toEqual({ kind: "pick", to: "+5511987654321", name: "Ana" });
    expect(parse("[contact] +12025550102 Your friend #MXN")).toEqual({ kind: "pick", to: "+12025550102", name: "Your friend", currency: "MXN" });
    expect(parse("send")).toEqual({ kind: "who" });
    expect(parse("15")).toEqual({ kind: "amount", amount: 15 });
    expect(parse("send ana 5")).toEqual({ kind: "send", amount: 5, to: "name:ana" });
    expect(parse("5 to ana")).toEqual({ kind: "send", amount: 5, to: "name:ana" });
    expect(parse("send 5 to ana")).toEqual({ kind: "send", amount: 5, to: "name:ana" });
    expect(parse("send 5 to +2348012345678")).toEqual({ kind: "send", amount: 5, to: "+2348012345678" });
    expect(parse("pay ABCD1234")).toEqual({ kind: "pay", code: "ABCD1234" });
  });
  it("shares a contact, taps an amount, then sends by name and from the recent list", async () => {
    const store = new FileStore(null);
    const sent: { kind: string; to: string; text: string; ids?: string[] }[] = [];
    const wa: any = {
      text: async (to: string, text: string) => sent.push({ kind: "text", to, text }),
      link: async (to: string, text: string) => sent.push({ kind: "link", to, text }),
      buttons: async (to: string, text: string, b: { id: string }[]) => sent.push({ kind: "buttons", to, text, ids: b.map((x) => x.id) }),
      list: async (to: string, text: string, _b: string, rows: { id: string }[]) => sent.push({ kind: "list", to, text, ids: rows.map((x) => x.id) }),
    };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => 0, quote: async () => 5.6 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000" };
    const bot = new Bot(cfg, store, wa, ledger, "22".repeat(32));
    const me = "2348012345678", ana = "5511987654321";
    await bot.handle(me, "send");
    expect(sent.at(-1)!.text).toContain("Tap + below, choose Contact");
    await bot.handle(me, `[contact] +${ana} Ana`);
    expect(sent.at(-1)).toMatchObject({ kind: "buttons", text: expect.stringContaining("How much to Ana?"), ids: ["5", "10", "20"] });
    await bot.handle(me, "5");
    expect(sent.at(-1)).toMatchObject({ kind: "link", text: expect.stringContaining("Send $5.00 to Ana.") });
    const t1 = (await store.transfersFor(me))[0];
    expect(t1).toMatchObject({ toPhone: ana, amountUsd: 5, currency: "BRL" });
    // A bare amount with nobody picked asks who to.
    await bot.handle(me, "7");
    expect(sent.at(-1)!.text).toContain("Who to?");
    await bot.handle(me, "send ana 3");
    expect(sent.at(-1)!.text).toContain("Send $3.00 to Ana.");
    await bot.handle(me, "send 2 to bob");
    expect(sent.at(-1)!.text).toContain("I don't know bob yet");
    await bot.handle(me, "send");
    expect(sent.at(-1)).toMatchObject({ kind: "list", ids: [`pick +${ana} #BRL`, "someone new"] });
    await bot.handle(me, `pick +${ana} #BRL`);
    expect(sent.at(-1)!.text).toContain("How much to Ana?");
  });
});

describe("delete my data", () => {
  const setup = (balance = 0) => {
    const store = new FileStore(null);
    const sent: { to: string; text: string }[] = [];
    const wa: any = { text: async (to: string, text: string) => sent.push({ to, text }), link: async (to: string, text: string) => sent.push({ to, text }), buttons: async (to: string, text: string) => sent.push({ to, text }) };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => balance, quote: async () => 20 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000" };
    return { store, sent, bot: new Bot(cfg, store, wa, ledger, "22".repeat(32)) };
  };
  const done = (code: string, from: string, to: string): any => ({ code, fromPhone: from, toPhone: to, fromName: "Ana", toName: "Ben", amountUsd: 5, currency: "NGN", quotedRate: 1, contractTransferId: 1, status: "delivered", txHashes: [], createdAt: 1, payout: { method: "bank", account: "0123456789", ref: "X" } });
  it("reads the command", () => {
    expect(parse("delete my data")).toEqual({ kind: "delete" });
    expect(parse("Delete my account")).toEqual({ kind: "delete" });
    expect(parse("delete my data now")).toEqual({ kind: "delete", confirm: true });
  });
  it("asks first, then removes the account, contact names and the number on past receipts", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348011110000", "hi");
    await bot.handle("2348022220000", "[contact] +2348011110000 Ana");
    await store.putTransfer(done("AAAA1111", "2348022220000", "2348011110000"));
    await bot.handle("2348011110000", "delete my data");
    expect(sent.at(-1)!.text).toContain("can't be deleted");
    expect(await store.getUser("2348011110000")).not.toBeNull();
    await bot.handle("2348011110000", "delete my data now");
    expect(sent.at(-1)!.text).toContain("deleted");
    expect(await store.getUser("2348011110000")).toBeNull();
    const t = (await store.getTransfer("AAAA1111"))!;
    expect(t.toPhone).toBe("deleted");
    expect(t.toName).toBeNull();
    expect(t.payout).toEqual({ method: "bank" });
    expect(t.fromPhone).toBe("2348022220000");
    expect((await store.getUser("2348022220000"))!.names?.["2348011110000"]).toBeUndefined();
  });
  it("won't while a send is in progress or money is still held", async () => {
    const a = setup();
    await a.store.putTransfer({ ...done("BBBB2222", "2348011110000", "2348022220000"), status: "funded" });
    await a.bot.handle("2348011110000", "delete my data now");
    expect(a.sent.at(-1)!.text).toContain("still in progress");
    expect(await a.store.getUser("2348011110000")).not.toBeNull();
    const b = setup(3);
    await b.bot.handle("2348011110000", "delete my data now");
    expect(b.sent.at(-1)!.text).toContain("You still have $3.00");
    expect(await b.store.getUser("2348011110000")).not.toBeNull();
  });
});

describe("adding money to the balance", () => {
  const setup = (balance = 0) => {
    const store = new FileStore(null);
    const sent: { kind: string; to: string; text: string; url?: string; buttons?: { id: string; title: string }[] }[] = [];
    const wa: any = {
      text: async (to: string, text: string) => sent.push({ kind: "text", to, text }),
      link: async (to: string, text: string, _l: string, url: string) => sent.push({ kind: "link", to, text, url }),
      buttons: async (to: string, text: string, buttons: { id: string; title: string }[]) => sent.push({ kind: "buttons", to, text, buttons }),
    };
    const ledger: any = { ensureAccount: async () => undefined, balanceUsd: async () => balance, quote: async () => 20 };
    const cfg: any = { WEB_URL: "https://starsends.vercel.app", PAYOUT_CURRENCY: "NGN", BOT_NUMBER: "15550000000" };
    return { store, sent, bot: new Bot(cfg, store, wa, ledger, "22".repeat(32)) };
  };
  it("reads add money in plain words", () => {
    expect(parse("add")).toEqual({ kind: "add" });
    expect(parse("Add money")).toEqual({ kind: "add" });
    expect(parse("add 20")).toEqual({ kind: "add", amount: 20 });
    expect(parse("top up $12.50")).toEqual({ kind: "add", amount: 12.5 });
    expect(parse("other ab12cd34")).toEqual({ kind: "other", code: "AB12CD34" });
    expect(parse("auto top-up")).toEqual({ kind: "auto" });
    expect(parse("auto on")).toEqual({ kind: "auto", set: "on" });
    expect(parse("Auto topup off")).toEqual({ kind: "auto", set: "off" });
    expect(parse("auto $10 $50")).toEqual({ kind: "auto", set: "on", below: 10, add: 50 });
  });
  it("offers amounts, then a page link to pay, never asking for card or bank details in the chat", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348011110000", "add");
    expect(sent.at(-1)!.buttons!.map((b) => b.title)).toEqual(["$10", "$20", "$50"]);
    await bot.handle("2348011110000", "add 20");
    const t = (await store.transfersFor("2348011110000"))[0];
    expect(t).toMatchObject({ kind: "topup", toPhone: "2348011110000", amountUsd: 20, status: "awaiting_payment" });
    expect(sent.at(-1)).toMatchObject({ kind: "link", url: `https://starsends.vercel.app/pay/${t.code}` });
    expect(sent.at(-1)!.text).not.toMatch(/card number|account number/i);
    await bot.handle("2348011110000", "add 5000");
    expect(sent.at(-1)!.text).toContain("from $1 to $1000.00");
  });
  it("sends in one tap when the balance covers it", async () => {
    const { store, sent, bot } = setup(30);
    await bot.handle("2348011110000", "send 20 to +2348099990000");
    const t = (await store.transfersFor("2348011110000"))[0];
    expect(sent.at(-1)!.kind).toBe("buttons");
    expect(sent.at(-1)!.buttons).toEqual([{ id: `pay ${t.code}`, title: "Send $20 now" }, { id: `other ${t.code}`, title: "Pay another way" }]);
    await bot.handle("2348011110000", `other ${t.code}`);
    expect(sent.at(-1)).toMatchObject({ kind: "link", url: `https://starsends.vercel.app/pay/${t.code}` });
  });
  it("shows the balance with Add money first", async () => {
    const { sent, bot } = setup(7.5);
    await bot.handle("2348011110000", "balance");
    expect(sent.at(-1)!.text).toContain("$7.50");
    expect(sent.at(-1)!.buttons!.map((b) => b.title)).toEqual(["Add money", "Send money", "History"]);
  });
  it("turns auto top-up on and off in the chat, with the test-network note", async () => {
    const { store, sent, bot } = setup();
    await bot.handle("2348011110000", "auto top-up");
    expect(sent.at(-1)!.buttons!.map((b) => b.title)).toEqual(["Turn it on", "Choose amounts"]);
    await bot.handle("2348011110000", "auto 10 50");
    expect((await store.getUser("2348011110000"))!.autoTopup).toEqual({ below: 10, add: 50 });
    expect(sent.at(-1)!.text).toContain("no card is charged");
    await bot.handle("2348011110000", "auto off");
    expect((await store.getUser("2348011110000"))!.autoTopup).toBeNull();
  });
  it("asks for Face ID approval before a one-tap send when it is turned on", async () => {
    const { store, sent, bot } = setup(30);
    await bot.handle("2348011110000", "hi");
    const u = (await store.getUser("2348011110000"))!;
    await store.putUser({ ...u, approveSends: true, passkeys: [{ id: "k1", publicKey: "x", counter: 0 }] });
    await bot.handle("2348011110000", "send 20 to +2348099990000");
    const t = (await store.transfersFor("2348011110000"))[0];
    await bot.handle("2348011110000", `pay ${t.code}`);
    expect(sent.at(-1)).toMatchObject({ kind: "link", url: `https://starsends.vercel.app/approve/${t.code}` });
    expect((await store.getTransfer(t.code))!.status).toBe("awaiting_payment");
  });
});

describe("site addresses", () => {
  it("answers Stellar addresses and passkeys on both the new and the old domain", async () => {
    const { siteHosts } = await import("../src/config.js");
    const { webOrigin } = await import("../src/passkeys.js");
    const cfg = { WEB_URL: "https://starsends.online", WEB_HOSTS: "starsends.online,starsends.vercel.app" };
    expect(siteHosts(cfg)).toEqual(["starsends.online", "starsends.vercel.app"]);
    expect(webOrigin(cfg.WEB_URL, "https://starsends.vercel.app", siteHosts(cfg)).rpID).toBe("starsends.vercel.app");
    expect(webOrigin(cfg.WEB_URL, "https://evil.example", siteHosts(cfg)).rpID).toBe("starsends.online");
  });
});

describe("account name check", () => {
  it("needs the right number length, finds the bank from a CLABE and gives the same name each time", async () => {
    const { checkName } = await import("../src/namecheck.js");
    expect(checkName("NGN", "Sunrise Bank", "0123")).toEqual({ ok: false, error: "That number should have 10 digits." });
    expect(checkName("NGN", "", "0123456789")).toEqual({ ok: false, error: "Pick the bank first." });
    const a = checkName("NGN", "Sunrise Bank", "0123456789");
    expect(a.ok && a.name).toMatch(/^[A-ZÁÉÍÓÚ]+ [A-ZÁÉÍÓÚ]+$/);
    expect(checkName("NGN", "Sunrise Bank", "0123456789")).toEqual(a);
    const m = checkName("MXN", "", "012180001234567891");
    expect(m.ok && m.bank).toBe("BBVA México");
    expect(checkName("BRL", "Nubank", "ana@email.com").ok).toBe(true);
  });
});
