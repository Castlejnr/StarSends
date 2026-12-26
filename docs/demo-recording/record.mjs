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

// Frames: screenshots at 2x, about 10 a second for the page in view and 2 a second for the others,
// each saved with its time. (Chrome's screencast gives 1x frames and pauses background tabs.)
let shotN = 0;
const targets = new Map(); // tag -> { page, clip, fps, next }
let focusTag = null, recording = true;
function cast(page, tag, clip) { targets.set(tag, { page, clip, next: 0 }); focusTag = tag; } // clip: a locator to capture just that element
const focus = (tag) => { focusTag = tag; };
const loop = (async () => {
  while (recording) {
    const now = Date.now();
    let did = false;
    for (const [tag, x] of targets) {
      const fps = tag === focusTag ? 10 : 2;
      if (now < x.next || x.page.isClosed()) continue;
      x.next = now + 1000 / fps;
      const t = Date.now() / 1000;
      const o = { type: "jpeg", quality: 88, animations: "allow", caret: "initial", timeout: 3000 };
      const buf = await (x.clip ? x.clip.screenshot(o) : x.page.screenshot(o)).catch(() => null);
      if (buf) writeFileSync(`${OUT}/frames/${tag}_${t.toFixed(3)}_${String(shotN++).padStart(6, "0")}.jpg`, buf);
      did = true;
    }
    if (!did) await sleep(15);
  }
})();
// A soft ring where each tap lands, so taps can be seen in the video.
await ctx.addInitScript(() => {
  try { localStorage.setItem("ss-theme", "light"); } catch {}
  addEventListener("pointerdown", (e) => {
    const d = document.createElement("div");
    d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(37,211,102,.28);border:2px solid rgba(37,211,102,.75);pointer-events:none;z-index:2147483647;transition:transform .45s ease-out,opacity .45s ease-out`;
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = "scale(1.6)"; d.style.opacity = "0"; });
    setTimeout(() => d.remove(), 600);
  }, true);
});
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

async function wpay(code) {
  // Pays a send from the test Stellar wallet W: the same transaction a wallet signs on the pay page, signed here.
  const { Keypair, Networks, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const W = Keypair.fromRawEd25519Seed(createHash("sha256").update(`starsends-e2e:${process.env.E2E_LABEL}`).digest());
  const BOT = process.env.BOT_URL.replace(/\/$/, "");
  const api = async (path, body) => { const x = await fetch(`${BOT}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const d = await x.json(); if (!x.ok) throw new Error(JSON.stringify(d)); return d; };
  const { xdr } = await api(`/api/transfers/${code}/wallet/build`, { account: W.publicKey() });
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); tx.sign(W);
  await api(`/api/transfers/${code}/wallet/submit`, { xdr: tx.toXDR() });
  return W.publicKey();
}
const count = async (loc, re) => (await loc.innerText().catch(() => "")).split(re).length - 1;
async function waitMore(loc, re, n0, secs) {
  for (let i = 0; i < secs * 2; i++) { if ((await count(loc, re)) > n0) return true; await sleep(500); }
  throw new Error(`timed out waiting for another ${re}`);
}
const lastPayCode = async (sp) => /\/pay\/([A-Z0-9]+)/.exec(await sp.locator("a.chip", { hasText: /^Pay/ }).last().getAttribute("href"))[1];

if (MODE === "extras") {
  try {
    const { s, r, sp, rp, pair } = await tryPages();
    const uname = `@demo.friend${pair[1].slice(1, 4)}${pair[1].slice(-2)}`;
    await say(rp, "hi");
    await waitText(rp, /Welcome to StarSends/, 30);
    cast(s, "S", s.locator(".phone").nth(0)); cast(r, "R", r.locator(".phone").nth(1));
    await r.bringToFront(); focus("R"); await sleep(1200);
    // 5. A Stellar address from their number or username.
    ev("R:address"); await say(rp, "my address");
    await waitText(rp, /Your Stellar address is/, 30); await sleep(3500);
    // 1. Send by WhatsApp username.
    await s.bringToFront(); focus("S"); await sleep(800);
    let n = await count(sp, /Pay \$/);
    ev("S:username", { uname }); await say(sp, `send 1 to ${uname} brl`);
    await waitMore(sp, /Pay \$/, n, 40); await sleep(2500);
    let code = await lastPayCode(sp); ev("code1", { code });
    let np = await count(sp, /Paid/);
    ev("W:pay1"); const Wpk = await wpay(code);
    await waitMore(sp, /Paid/, np, 180); ev("S:paid1"); await sleep(2500);
    // 4. The receiver says "Not for me, send it back".
    await r.bringToFront(); focus("R");
    await waitText(rp, /You've got \$1\.00/, 120); ev("R:told1"); await sleep(2500);
    ev("R:tapGet1");
    let [claim] = await Promise.all([ctx.waitForEvent("page"), rp.locator("a.chip", { hasText: /Get my money/ }).last().click()]);
    cast(claim, "C"); await claim.waitForLoadState("networkidle"); await sleep(3000);
    ev("C:notForMe"); await claim.getByRole("button", { name: /Not for me, send it back/ }).click(); await sleep(2500);
    ev("C:sendBack"); await claim.locator("button.cta.danger").click(); await sleep(4000);
    await dump(claim, "decline"); ev("C:sentBack");
    await s.bringToFront(); focus("S");
    await waitText(sp, /declined your/, 120); ev("S:declined"); await sleep(3500);
    // 3. Collect to their own Stellar wallet, and save it as their usual place (optional).
    let nh = await count(sp, /How much/);
    ev("S:recent"); await say(sp, "send");
    await waitText(sp, /Who to\?/, 30); await sleep(1500);
    await sp.locator(".bubble").last().locator("button.chip").filter({ hasNotText: "Someone new" }).first().click();
    await waitMore(sp, /How much/, nh, 30); await sleep(1200);
    n = await count(sp, /Pay \$/);
    ev("S:amount2"); await say(sp, "1");
    await waitMore(sp, /Pay \$/, n, 40); await sleep(2000);
    code = await lastPayCode(sp); ev("code2", { code });
    np = await count(sp, /Paid/);
    ev("W:pay2"); await wpay(code);
    await waitMore(sp, /Paid/, np, 180); ev("S:paid2"); await sleep(2000);
    await r.bringToFront(); focus("R");
    let ng = await count(rp, /Get my money/);
    await sleep(3000); ev("R:told2");
    [claim] = await Promise.all([ctx.waitForEvent("page"), rp.locator("a.chip", { hasText: /Get my money/ }).last().click()]);
    cast(claim, "C2"); await claim.waitForLoadState("networkidle"); await sleep(2500);
    ev("C2:wallet"); await claim.getByRole("radio", { name: /My own Stellar wallet/ }).click(); await sleep(1000);
    await claim.getByLabel("Stellar address").click(); await claim.getByLabel("Stellar address").pressSequentially(Wpk, { delay: 18 }); await sleep(600);
    ev("C2:remember"); await claim.locator("label.check-row input[type=checkbox]").check(); await sleep(1500);
    ev("C2:continue"); await claim.getByRole("button", { name: "Continue" }).click(); await sleep(3000);
    ev("C2:send"); await claim.locator("button.cta").last().click(); await sleep(5000);
    await dump(claim, "wallet"); ev("C2:sent");
    await r.bringToFront(); focus("R");
    await waitText(rp, /Done\./, 240); ev("R:done2"); await sleep(3000);
    // 2. The next payment goes straight to that wallet, with no collect step.
    await s.bringToFront(); focus("S");
    n = await count(sp, /Pay \$/);
    ev("S:username3"); await say(sp, `send 1 to ${uname} brl`);
    await waitMore(sp, /Pay \$/, n, 40); await sleep(2000);
    code = await lastPayCode(sp); ev("code3", { code });
    ev("W:pay3"); await wpay(code);
    await waitText(sp, /straight to the place they picked/, 180); ev("S:paid3"); await sleep(3000);
    await r.bringToFront(); focus("R");
    await waitText(rp, /as you set/, 120); ev("R:auto3"); await sleep(4000);
    // 6. Take the account to any Stellar wallet: the recovery phrase (blurred in this video).
    const a = await ctx.newPage();
    cast(a, "A");
    await a.goto(`${SITE}/account`, { waitUntil: "networkidle" }); await sleep(1500);
    ev("A:phone"); await a.getByLabel("WhatsApp number").click(); await a.getByLabel("WhatsApp number").pressSequentially(`+${pair[1]}`, { delay: 60 }); await sleep(500);
    await a.getByRole("button", { name: "Send me a code" }).click(); await sleep(2500);
    let otp = null;
    for (let i = 0; i < 40 && !otp; i++) { const m = /Your StarSends code is (\d{4,8})/.exec(await rp.innerText()); otp = m?.[1]; if (!otp) await sleep(500); }
    ev("A:code"); await a.getByLabel("Code").click(); await a.getByLabel("Code").pressSequentially(otp, { delay: 90 }); await sleep(500);
    await a.getByRole("button", { name: "Open my account" }).click(); await a.waitForLoadState("networkidle"); await sleep(3000);
    ev("A:open");
    await a.addStyleTag({ content: "h2 ~ .copyline .mono-inline { filter: blur(7px); }" });
    await a.getByRole("button", { name: "Show recovery phrase" }).scrollIntoViewIfNeeded(); await sleep(2000);
    ev("A:reveal"); await a.getByRole("button", { name: "Show recovery phrase" }).click(); await sleep(1800);
    await a.getByRole("button", { name: "Show it" }).click(); await sleep(2500);
    await a.locator("text=Recovery phrase").first().scrollIntoViewIfNeeded(); await sleep(4000);
    await dump(a, "account"); ev("A:end");
    ev("PASSED");
  } catch (e) {
    ev("FAILED", { error: String(e?.stack ?? e).slice(0, 2000) });
    for (const [i, p] of ctx.pages().entries()) await dump(p, `fail_page${i}`);
    process.exitCode = 1;
  } finally {
    await sleep(500); recording = false; await loop; await browser.close();
  }
} else try {
  const { s, r, sp, rp, pair } = await tryPages();
  // The receiver has used StarSends before (said hi), so StarSends tells them itself.
  await say(rp, "hi");
  await waitText(rp, /Welcome to StarSends/, 30);
  cast(r, "R", r.locator(".phone").nth(1)); cast(s, "S", s.locator(".phone").nth(0));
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
    cast(pay, "P");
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
    await s.bringToFront(); focus("S");
    // The card payment lands, the contract locks it, the bot tells both sides.
    await waitText(sp, /Paid|locked|held safely for/i, 240);
    ev("S:paid"); await sleep(3000);
    await waitText(rp, /Get my money|You've got/i, 120);
    focus("R"); ev("R:told"); await sleep(3500);
    ev("R:tapGet");
    const [claim] = await Promise.all([ctx.waitForEvent("page"), rp.locator("a.chip", { hasText: /Get my money/ }).last().click()]);
    cast(claim, "C");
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
    await r.bringToFront(); focus("R");
    await waitText(rp, /Done|on its way|sent to/i, 240);
    ev("R:done"); await sleep(2500);
    focus("S");
    await waitText(sp, /Delivered|collected/i, 240);
    ev("S:delivered"); await sleep(3000);
    const rc = await ctx.newPage();
    cast(rc, "X");
    ev("X:open");
    await rc.goto(`${SITE}/r/${code}`, { waitUntil: "networkidle" }); await sleep(3500);
    ev("X:scroll");
    await rc.mouse.wheel(0, 450); await sleep(2500);
    ev("X:proof");
    await rc.locator("summary", { hasText: "Proof on Stellar" }).first().click().catch(() => {}); await sleep(1500);
    await rc.mouse.wheel(0, 500); await sleep(4000);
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
    focus("R"); ev("R:told"); await sleep(3000);
    focus("S");
    // Nobody taps it. The test bot's deadline is short; the contract refunds on its own.
    await waitText(sp, /wasn't collected in time/i, 400);
    ev("S:refunded"); await sleep(3500);
    const rc = await ctx.newPage();
    cast(rc, "X");
    ev("X:open");
    await rc.goto(`${SITE}/r/${code}`, { waitUntil: "networkidle" }); await sleep(3500);
    ev("X:scroll");
    await rc.mouse.wheel(0, 450); await sleep(2500);
    ev("X:proof");
    await rc.locator("summary", { hasText: "Proof on Stellar" }).first().click().catch(() => {}); await sleep(1500);
    await rc.mouse.wheel(0, 500); await sleep(4000);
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
  recording = false; await loop;
  await browser.close();
}
