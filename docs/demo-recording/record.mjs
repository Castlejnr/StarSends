// Records the real StarSends flow for the demo video: the /try page's two chats talking to the
// live bot, the pay page, the test anchor's card page, the collect page and the receipt.
// Every page is screencast (Chrome DevTools) at 2x, frames saved with their times, and an event
// log says what happened when, so the edit can cut and caption without faking anything.
//   MODE=live   SITE=https://starsends.vercel.app                full send, card in, bank payout
//   MODE=refund SITE=http://localhost:3000 BOT_URL=<test bot>    a send nobody collects comes back
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";

const MODE = process.env.MODE ?? "live";
const SITE = (process.env.SITE ?? "https://starsends.vercel.app").replace(/\/$/, "");
const OUT = process.env.OUT ?? "out";
mkdirSync(`${OUT}/frames`, { recursive: true });
const events = [];
const ev = (name, extra = {}) => { const e = { t: Date.now() / 1000, name, ...extra }; events.push(e); console.log(new Date().toISOString(), name, JSON.stringify(extra)); writeFileSync(`${OUT}/events.json`, JSON.stringify(events, null, 1)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, colorScheme: "light", locale: "en-US" });

let shotN = 0;
async function cast(page, tag) {
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
    const n = String(shotN++).padStart(6, "0");
    const t = metadata.timestamp ?? Date.now() / 1000;
    writeFileSync(`${OUT}/frames/${tag}_${t.toFixed(3)}_${n}.jpg`, Buffer.from(data, "base64"));
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 860, maxHeight: 1800, everyNthFrame: 1 });
  return cdp;
}
async function dump(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {});
  writeFileSync(`${OUT}/${name}.html`, await page.content().catch(() => ""));
}
// Where each chat sits on its page, so the edit can crop the phone.
async function box(page, sel, tag) {
  const b = await page.locator(sel).first().boundingBox();
  ev(`box:${tag}`, { ...b, scrollY: await page.evaluate(() => scrollY) });
}

async function tryPages() {
  // Two tabs share one demo-number pair (it's kept in localStorage): one shows the sender's chat, one the receiver's.
  const s = await ctx.newPage();
  await s.goto(`${SITE}/try`, { waitUntil: "networkidle" });
  await s.getByRole("radio", { name: /Brazil/ }).click();
  const r = await ctx.newPage();
  await r.goto(`${SITE}/try`, { waitUntil: "networkidle" });
  const pair = JSON.parse(await s.evaluate(() => localStorage.getItem("ss-demo-pair")));
  ev("pair", { sender: pair[0], receiver: pair[1] });
  const sp = s.locator(".phone").nth(0), rp = r.locator(".phone").nth(1);
  await sp.scrollIntoViewIfNeeded(); await s.evaluate(() => scrollBy(0, document.querySelectorAll(".phone")[0].getBoundingClientRect().top - 74));
  await r.evaluate(() => scrollBy(0, document.querySelectorAll(".phone")[1].getBoundingClientRect().top - 74));
  return { s, r, sp, rp, pair };
}
async function say(phoneLoc, text) {
  await phoneLoc.locator("input[aria-label=Message]").click();
  await phoneLoc.locator("input[aria-label=Message]").pressSequentially(text, { delay: 70 });
  await sleep(300);
  await phoneLoc.locator("button.cta[type=submit]").click();
}
async function waitText(loc, re, secs) {
  for (let i = 0; i < secs * 2; i++) { if (re.test(await loc.innerText().catch(() => ""))) return true; await sleep(500); }
  throw new Error(`timed out waiting for ${re}`);
}

try {
  const { s, r, sp, rp, pair } = await tryPages();
  // The receiver has used StarSends before (said hi), so StarSends tells them itself.
  await say(rp, "hi");
  await waitText(rp, /Welcome to StarSends/, 30);
  await cast(s, "S"); await cast(r, "R");
  await box(s, ".phone >> nth=0", "S"); await box(r, ".phone >> nth=1", "R");
  await sleep(1500);

  ev("S:plus");
  await sp.locator("button.plus").click(); await sleep(900);
  ev("S:contact");
  await sp.locator(".sheet .row-btn").click();
  await waitText(sp, /How much to/, 30); await sleep(1200);
  if (MODE === "refund") { ev("S:amount", { amt: "1" }); await say(sp, "1"); }
  else { ev("S:amount", { amt: "$5" }); await sp.getByRole("button", { name: "$5", exact: true }).last().click(); }
  await waitText(sp, /Pay \$/, 40); await sleep(2500);
  const payLink = await sp.locator("a.chip", { hasText: /^Pay/ }).last().getAttribute("href");
  const code = /\/pay\/([A-Z0-9]+)/.exec(payLink)[1];
  ev("code", { code, payLink });

  if (MODE === "live") {
    ev("S:tapPay");
    const [pay] = await Promise.all([ctx.waitForEvent("page"), sp.locator("a.chip", { hasText: /^Pay/ }).last().click()]);
    await cast(pay, "P");
    await pay.waitForLoadState("networkidle"); await sleep(2500);
    await dump(pay, "pay");
    ev("P:tapCard");
    for (let k = 0; ; k++) {
      await pay.getByRole("button", { name: /by card or bank/ }).first().click();
      const left = await pay.waitForURL((u) => !u.href.startsWith(SITE), { timeout: 45000 }).then(() => true, () => false);
      if (left) break;
      ev("P:retry", { alert: await pay.locator("[role=alert]").first().innerText().catch(() => "") });
      if (k >= 2) throw new Error("the payment page didn't open");
    }
    await pay.waitForLoadState("networkidle").catch(() => {}); await sleep(2000);
    ev("A:open", { url: pay.url().split("?")[0] });
    await dump(pay, "anchor1");
    // The test anchor's own form. Test data only.
    for (let step = 0; step < 4; step++) {
      const inputs = pay.locator("input:visible");
      const n = await inputs.count();
      for (let i = 0; i < n; i++) {
        const el = inputs.nth(i);
        const meta = ((await el.getAttribute("name")) ?? "") + " " + ((await el.getAttribute("id")) ?? "") + " " + ((await el.getAttribute("placeholder")) ?? "") + " " + ((await el.getAttribute("type")) ?? "");
        const lab = await el.evaluate((e) => (e.labels?.[0]?.innerText ?? e.closest("label")?.innerText ?? e.parentElement?.innerText ?? "")).catch(() => "");
        const k = (meta + " " + lab).toLowerCase();
        const v = /amount/.test(k) ? "5" : /first/.test(k) ? "Test" : /last/.test(k) ? "Sender" : /mail/.test(k) ? "test@example.com" : null;
        if (v != null && !(await el.inputValue().catch(() => ""))) { await el.click(); await el.pressSequentially(v, { delay: 60 }); }
      }
      await sleep(800);
      await dump(pay, `anchor_step${step}`);
      const btn = pay.getByRole("button", { name: /submit|continue|confirm|deposit|next|proceed/i }).first();
      if (!(await btn.isVisible().catch(() => false))) break;
      ev("A:submit", { step });
      await btn.click();
      await pay.waitForLoadState("networkidle").catch(() => {}); await sleep(3000);
    }
    await dump(pay, "anchor_end");
    ev("A:done", { url: pay.url().split("?")[0] });
    await sleep(3000);
    await s.bringToFront();
    // The card payment lands, the contract locks it, the bot tells both sides.
    await waitText(sp, /Paid|locked|held safely for/i, 240);
    ev("S:paid"); await sleep(3000);
    await waitText(rp, /Get my money|You've got/i, 120);
    ev("R:told"); await sleep(3500);
    ev("R:tapGet");
    const [claim] = await Promise.all([ctx.waitForEvent("page"), rp.locator("a.chip", { hasText: /Get my money/ }).last().click()]);
    await cast(claim, "C");
    await claim.waitForLoadState("networkidle"); await sleep(3500);
    await dump(claim, "claim1");
    ev("C:bank");
    await claim.getByRole("radio", { name: /Bank or mobile money/ }).click(); await sleep(1200);
    for (const [lab, v] of [["Account or mobile money number", "48210033"], ["Bank or provider", "Banco Azul"], ["Name on the account", "Ana Souza"]]) {
      await claim.getByLabel(lab).click(); await claim.getByLabel(lab).pressSequentially(v, { delay: 70 }); await sleep(300);
    }
    await sleep(800);
    ev("C:continue");
    await claim.getByRole("button", { name: "Continue" }).click(); await sleep(3000);
    await dump(claim, "claim2");
    ev("C:send");
    await claim.locator("button.cta").last().click();
    await claim.waitForLoadState("networkidle").catch(() => {}); await sleep(4000);
    await dump(claim, "claim3");
    ev("C:sent");
    await r.bringToFront();
    await waitText(rp, /Done|on its way|sent to/i, 240);
    ev("R:done"); await sleep(2500);
    await waitText(sp, /Delivered|collected/i, 240);
    ev("S:delivered"); await sleep(3000);
    const rc = await ctx.newPage();
    await cast(rc, "X");
    ev("X:open");
    await rc.goto(`${SITE}/r/${code}`, { waitUntil: "networkidle" }); await sleep(3500);
    ev("X:scroll");
    await rc.mouse.wheel(0, 500); await sleep(3500);
    await rc.mouse.wheel(0, 600); await sleep(3500);
    await dump(rc, "receipt");
    ev("X:end");
  } else {
    // Paid from the test Stellar wallet W (the same steps a wallet takes, signed here), then nobody collects.
    const { Keypair, Networks, TransactionBuilder } = await import("@stellar/stellar-sdk");
    const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
    const BOT = process.env.BOT_URL.replace(/\/$/, "");
    const api = async (path, body) => { const x = await fetch(`${BOT}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const d = await x.json(); if (!x.ok) throw new Error(JSON.stringify(d)); return d; };
    ev("W:pay");
    const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(W);
    await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
    await waitText(sp, /Paid|held safely for/i, 180);
    ev("S:paid"); await sleep(3000);
    await waitText(rp, /You've got/i, 120);
    ev("R:told"); await sleep(3000);
    // Nobody taps it. The test bot's deadline is short; the contract refunds on its own.
    await waitText(sp, /wasn't collected in time/i, 400);
    ev("S:refunded"); await sleep(3500);
    const rc = await ctx.newPage();
    await cast(rc, "X");
    ev("X:open");
    await rc.goto(`${SITE}/r/${code}`, { waitUntil: "networkidle" }); await sleep(3500);
    ev("X:scroll");
    await rc.mouse.wheel(0, 500); await sleep(3500);
    await rc.mouse.wheel(0, 600); await sleep(3000);
    await dump(rc, "receipt");
    ev("X:end");
  }
  ev("PASSED");
} catch (e) {
  ev("FAILED", { error: String(e?.stack ?? e).slice(0, 2000) });
  for (const [i, p] of ctx.pages().entries()) await dump(p, `fail_page${i}`);
  process.exitCode = 1;
} finally {
  await sleep(500);
  await browser.close();
}
